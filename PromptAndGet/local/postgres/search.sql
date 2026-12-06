CREATE TABLE IF NOT EXISTS localities (
    id text PRIMARY KEY,
    name text NOT NULL,
    point geography(Point,4326) NOT NULL
);
CREATE INDEX IF NOT EXISTS localities_gist ON localities USING gist(point);
INSERT INTO localities (id,name,point) VALUES
    ('gdansk','Gdańsk',ST_Point(18.646,54.352,4326)::geography),
    ('krakow','Kraków',ST_Point(19.945,50.064,4326)::geography),
    ('warszawa','Warszawa',ST_Point(21.012,52.230,4326)::geography),
    ('zywiec','Żywiec',ST_Point(19.192,49.689,4326)::geography)
ON CONFLICT DO NOTHING;

DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_constraint WHERE conrelid='profiles'::regclass
              AND conname='profiles_mode_check' AND pg_get_constraintdef(oid) NOT LIKE '%sell%') THEN
        ALTER TABLE profiles DROP CONSTRAINT profiles_mode_check;
        ALTER TABLE profiles ADD CONSTRAINT profiles_mode_check CHECK(mode IN ('give','lend','help','swap','sell'));
    END IF;
END $$;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS direction text NOT NULL DEFAULT 'offer' CHECK(direction IN ('offer','request'));
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS listing_price integer CHECK(listing_price>=0);
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS price_unit text NOT NULL DEFAULT 'total' CHECK(price_unit IN ('total','item','hour','day'));
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS quantity_available integer NOT NULL DEFAULT 1 CHECK(quantity_available>=0);
ALTER TABLE noter_searches ADD COLUMN IF NOT EXISTS budget_minor integer CHECK(budget_minor>=0);

CREATE TABLE IF NOT EXISTS search_preferences (
    user_id text PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    data jsonb NOT NULL CHECK (jsonb_typeof(data)='object')
);
CREATE TABLE IF NOT EXISTS search_documents (
    id text PRIMARY KEY,
    source text NOT NULL CHECK (source IN ('profile','market')),
    source_id text NOT NULL,
    owner_id text REFERENCES accounts(id),
    title text NOT NULL,
    city text NOT NULL,
    locality_id text REFERENCES localities(id),
    direction text NOT NULL DEFAULT 'offer',
    price_unit text NOT NULL DEFAULT 'total',
    quantity_available integer NOT NULL DEFAULT 1,
    kind text NOT NULL,
    specialty text NOT NULL,
    transaction_type text NOT NULL,
    price_minor integer CHECK (price_minor >= 0),
    max_price_minor integer CHECK (max_price_minor >= 0),
    availability text NOT NULL,
    remote integer NOT NULL,
    active integer NOT NULL,
    search_text text NOT NULL,
    embedding_text text NOT NULL,
    terms tsvector NOT NULL,
    hash text NOT NULL,
    attempts integer NOT NULL DEFAULT 0,
    retry_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (source,source_id)
);
ALTER TABLE search_documents ADD COLUMN IF NOT EXISTS max_price_minor integer CHECK (max_price_minor >= 0);
ALTER TABLE search_documents ADD COLUMN IF NOT EXISTS direction text NOT NULL DEFAULT 'offer';
ALTER TABLE search_documents ADD COLUMN IF NOT EXISTS price_unit text NOT NULL DEFAULT 'total';
ALTER TABLE search_documents ADD COLUMN IF NOT EXISTS quantity_available integer NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS search_terms ON search_documents USING gin(terms) WHERE active=1;
CREATE INDEX IF NOT EXISTS search_trigrams ON search_documents USING gin(search_text gin_trgm_ops) WHERE active=1;
CREATE INDEX IF NOT EXISTS search_filters ON search_documents (locality_id,kind,transaction_type,price_minor) WHERE active=1;
CREATE INDEX IF NOT EXISTS search_index_queue ON search_documents(retry_at) WHERE active=1;
CREATE TABLE IF NOT EXISTS search_embeddings (
    hash text NOT NULL,
    model_version text NOT NULL,
    embedding vector(256) NOT NULL,
    PRIMARY KEY (hash,model_version)
);

CREATE OR REPLACE FUNCTION pag_search_text(value text) RETURNS text LANGUAGE sql STABLE AS $$
    SELECT lower(unaccent(regexp_replace(
        regexp_replace(normalize(value, NFKC), '[[:alnum:]._%+\-]+@[[:alnum:].\-]+\.[[:alpha:]]{2,}', ' ', 'gi'),
        '(\+?48[ .-]?)?(\d[ .-]?){8}\d([^0-9]|$)', ' ', 'g')))
$$;

CREATE OR REPLACE FUNCTION pag_index_listing() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    listing record;
    namespace text;
    source_key text;
    material text;
    body text;
    signature text;
    previous_hash text;
BEGIN
    namespace := CASE WHEN TG_TABLE_NAME='profiles' THEN 'profile' ELSE 'market' END;
    IF TG_OP='DELETE' THEN
        DELETE FROM search_documents WHERE id=namespace || ':' || OLD.id RETURNING hash INTO previous_hash;
        DELETE FROM search_embeddings e WHERE e.hash=previous_hash AND NOT EXISTS
            (SELECT FROM search_documents d WHERE d.hash=e.hash);
        RETURN OLD;
    END IF;
    source_key := namespace || ':' || NEW.id;
    SELECT hash INTO previous_hash FROM search_documents WHERE id=source_key;
    IF namespace='profile' THEN
        SELECT NEW.owner_id owner_id, NEW.title title, NEW.city city, NEW.kind kind, NEW.specialty specialty,
            NEW.direction, NEW.price_unit, NEW.quantity_available,
            NEW.mode mode, CASE WHEN NEW.mode='give' THEN 0 ELSE COALESCE(NEW.listing_price,(SELECT min((service->>'price')::integer)
                       FROM jsonb_array_elements(NEW.services_json::jsonb) service)) END price,
            CASE WHEN NEW.mode='give' THEN 0 ELSE GREATEST((SELECT max((service->>'price')::integer)
                       FROM jsonb_array_elements(NEW.services_json::jsonb) service),NEW.listing_price) END max_price,
            NEW.availability availability, NEW.remote remote, NEW.active active,
            concat_ws(' ', NEW.title, NEW.description, NEW.tags_json, NEW.signals_json, NEW.specialty,
                        (SELECT string_agg(service->>'name',' ' ORDER BY position)
                         FROM jsonb_array_elements(NEW.services_json::jsonb) WITH ORDINALITY AS services(service,position))) content
            INTO listing;
    ELSE
        SELECT NULL::text owner_id, NEW.title title, NEW.city city, 'thing' kind, NEW.category specialty,
            'offer' direction,'item' price_unit,NEW.available quantity_available,
            'sell' mode, NEW.price price, NEW.price max_price, 'Dostępny w Używanych' availability, 0 remote, NEW.available active,
            concat_ws(' ',NEW.title,NEW.description,NEW.specs,NEW.category) content
            INTO listing;
    END IF;
    material := pag_search_text(listing.content);
    body := material || ' ' || pag_search_text(listing.city);
    signature := encode(sha256(convert_to(material,'UTF8')),'hex');
    INSERT INTO search_documents AS previous (id,source,source_id,owner_id,title,city,locality_id,direction,price_unit,quantity_available,kind,specialty,
        transaction_type,price_minor,max_price_minor,availability,remote,active,search_text,embedding_text,terms,hash)
    VALUES (source_key,namespace,NEW.id,listing.owner_id,listing.title,listing.city,
        (SELECT id FROM localities WHERE id=trim(split_part(pag_search_text(listing.city),',',1))),
        listing.direction,listing.price_unit,listing.quantity_available,listing.kind,listing.specialty,listing.mode,listing.price,listing.max_price,listing.availability,listing.remote,listing.active,
        body,material,setweight(to_tsvector('simple',pag_search_text(listing.title)),'A') ||
        setweight(to_tsvector('simple',body),'B'),signature)
    ON CONFLICT (id) DO UPDATE SET owner_id=excluded.owner_id,title=excluded.title,city=excluded.city,
        locality_id=excluded.locality_id,direction=excluded.direction,price_unit=excluded.price_unit,
        quantity_available=excluded.quantity_available,kind=excluded.kind,specialty=excluded.specialty,
        transaction_type=excluded.transaction_type,price_minor=excluded.price_minor,max_price_minor=excluded.max_price_minor,availability=excluded.availability,
        remote=excluded.remote,active=excluded.active,search_text=excluded.search_text,embedding_text=excluded.embedding_text,
        terms=excluded.terms,hash=excluded.hash,
        retry_at=CASE WHEN previous.hash=excluded.hash THEN previous.retry_at ELSE now() END,
        attempts=CASE WHEN previous.hash=excluded.hash THEN previous.attempts ELSE 0 END;
    IF previous_hash IS DISTINCT FROM signature THEN
        DELETE FROM search_embeddings e WHERE e.hash=previous_hash AND NOT EXISTS
            (SELECT FROM search_documents d WHERE d.hash=e.hash);
    END IF;
    RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER profiles_search_index AFTER INSERT OR UPDATE OR DELETE ON profiles
    FOR EACH ROW EXECUTE FUNCTION pag_index_listing();
CREATE OR REPLACE TRIGGER market_search_index AFTER INSERT OR UPDATE OR DELETE ON market_items
    FOR EACH ROW EXECUTE FUNCTION pag_index_listing();
