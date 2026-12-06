import { ArrowDownToLine, ArrowLeft, ArrowRight, LogIn, UserRoundPlus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { Community } from '../community'
import { AppLink } from '../app-links'
import { analyzeCv, cvExtensions, validateCv } from '../cv'
import type { CvSuggestion } from '../cv'
import { RobotDialogue } from './RobotDialogue'
import type { RobotChoice } from './RobotDialogue'

type Phase = 'choose' | 'method' | 'login' | 'register' | 'cv' | 'upload' | 'guest' | 'done'

const content: Record<Phase, [string, string]> = {
  choose: ['Hej, jestem Twoim przewodnikiem', 'Jak zaczynamy? Wybierz odpowiedź z mojej dłoni.'],
  method: ['Masz już konto?', 'Zaloguję Cię lub pomogę Ci założyć konto.'],
  login: ['Miło Cię widzieć!', 'Podaj e-mail i hasło, a poprowadzę Cię dalej.'],
  register: ['Załóżmy Ci konto', 'Wypełnij formularz, żeby dodawać oferty, rozmawiać i umawiać terminy.'],
  cv: ['Chcesz dodać CV?', 'Przygotuję z niego szkic oferty umiejętności do Twojej akceptacji.'],
  upload: ['Wybierz plik CV', 'Przyjmuję PDF, DOCX, TXT, MD, PNG, JPG lub WebP do 10 MB.'],
  guest: ['Ruszajmy!', 'Możesz szukać i przeglądać oferty bez konta. Od czego zaczniemy?'],
  done: ['Jesteśmy gotowi', 'Co chcesz teraz zrobić?'],
}

const nextChoices = {
  choose: [{ phase: 'method', label: 'Moje konto', icon: LogIn }, { phase: 'guest', label: 'Wejdź jako gość', icon: ArrowRight }],
  method: [{ phase: 'login', label: 'Logowanie', icon: LogIn }, { phase: 'register', label: 'Rejestracja', icon: UserRoundPlus }],
  cv: [{ phase: 'upload', label: 'Dodaj CV', icon: ArrowDownToLine }, { phase: 'done', label: 'Pomiń', icon: ArrowRight }],
} as const

export default function MobileRobotPage({ community, initialPhase = 'choose', destination, navigate, onCv, onAuthenticated }: {
  community: Community
  initialPhase?: 'choose' | 'login' | 'register'
  destination?: string
  navigate: (href: string) => void
  onAuthenticated: () => void
  onCv: (accountId: string, proposal: CvSuggestion) => void
}) {
  const [phase, setPhase] = useState<Phase>(initialPhase)
  const [file, setFile] = useState<File>()
  const [pending, setPending] = useState(false)
  const [issue, setIssue] = useState('')
  const upload = useRef<AbortController | null>(null)
  const mounted = useRef(false)
  const welcomed = phase === 'choose' && community.user
  const title = welcomed ? `Cześć, ${welcomed.name}!` : content[phase][0]
  const message = welcomed ? 'Co dziś zrobimy? Mogę Cię oprowadzić lub pomóc ze szkicem oferty.' : content[phase][1]

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      upload.current?.abort()
    }
  }, [])

  function go(next: Phase) {
    upload.current?.abort()
    setFile(undefined)
    setIssue('')
    setPending(false)
    setPhase(next)
  }

  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || !community.ready) return
    const values = Object.fromEntries(new FormData(event.currentTarget))
    if (phase === 'register' && values.password !== values.repeat) {
      setIssue('Hasła muszą być takie same.')
      return
    }
    setIssue('')
    setPending(true)
    try {
      const { name, email, password } = values
      await community.authenticate(phase === 'register' ? 'register' : 'login', { name, email, password })
      onAuthenticated()
      if (!mounted.current) return
      if (destination) navigate(destination)
      else if (phase === 'register') go('cv')
      else navigate('/mobile/plan')
    } catch (error) {
      setIssue((error as Error).message)
      setPending(false)
    }
  }

  async function importCv(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!file || pending || !community.user) return
    const accountId = community.user.id
    const controller = new AbortController()
    upload.current = controller
    setIssue('')
    setPending(true)
    try {
      const proposal = await analyzeCv(file, controller.signal)
      if (!controller.signal.aborted) onCv(accountId, proposal)
    } catch (error) {
      if (!controller.signal.aborted) setIssue((error as Error).message)
    } finally {
      if (!controller.signal.aborted) setPending(false)
    }
  }

  const previous = phase === 'upload' ? 'cv' : phase === 'login' || phase === 'register' ? 'method' : 'choose'
  const isAuth = phase === 'login' || phase === 'register'
  let choices: readonly RobotChoice[] | undefined
  if (welcomed) {
    choices = [{ label: 'Pokaż możliwości', href: '/mobile/plan' }, { label: 'Dodaj CV', action: () => go('upload'), icon: ArrowDownToLine }]
  } else if (phase === 'choose' || phase === 'method' || phase === 'cv') {
    choices = nextChoices[phase].map(choice => ({
      label: choice.label, icon: choice.icon, action: () => go(choice.phase),
    }))
  } else if (phase === 'guest' || phase === 'done') {
    choices = [{ label: 'Szukaj z AI', href: '/szukaj' }, { label: 'Pokaż możliwości', href: '/mobile/plan' }]
  }

  return <main className="mobile-robot-onboarding">
    {phase !== 'choose' && <button className="mobile-robot-back" type="button" disabled={isAuth && pending}
      onClick={() => initialPhase !== 'choose' && phase === initialPhase ? navigate(destination || '/mobile/plan') : go(previous)}>
      <ArrowLeft size={17} /> Wróć
    </button>}
    <RobotDialogue step={phase} title={title} message={message} choices={choices} navigate={navigate} pageHeading
      mood={issue ? 'sad' : phase === 'choose' ? 'neutral' : 'happy'} registering={phase === 'register'} compact={isAuth || phase === 'upload'} />

    {isAuth && <form key={phase} className={'mobile-robot-panel' + (phase === 'register' ? ' mobile-robot-roll' : '')}
      onSubmit={authenticate} data-nav-key="2" data-nav-container="true">
      <div className="mobile-robot-fields">
        {phase === 'register' && <label>Imię lub nazwa<input name="name" autoComplete="name" required minLength={2} maxLength={60} /></label>}
        <label>E-mail<input name="email" type="email" autoComplete="username" required maxLength={150} /></label>
        <label>Hasło<input name="password" type="password" autoComplete={phase === 'register' ? 'new-password' : 'current-password'}
          required minLength={8} maxLength={128} /></label>
        {phase === 'register' && <label>Powtórz hasło<input name="repeat" type="password" autoComplete="new-password" required minLength={8} maxLength={128} /></label>}
        {issue && <p className="mobile-robot-error" role="alert">{issue}</p>}
        <button type="submit" className="mobile-robot-primary mobile-robot-submit" disabled={pending || !community.ready}>
          {pending ? 'Chwileczkę…' : phase === 'register' ? 'Zarejestruj się' : 'Zaloguj się'} <ArrowRight size={18} />
        </button>
      </div>
    </form>}

    {phase === 'upload' && <form className="mobile-robot-panel" onSubmit={importCv} data-nav-key="2" data-nav-container="true">
      <div className="mobile-robot-fields">
        <label>Plik CV<input type="file" accept={cvExtensions} disabled={pending} onChange={event => {
          const selected = event.target.files?.[0]
          setIssue('')
          setFile(undefined)
          if (selected) {
            try { validateCv(selected); setFile(selected) }
            catch (error) { event.target.value = ''; setIssue((error as Error).message) }
          }
        }} /></label>
        {issue && <p className="mobile-robot-error" role="alert">{issue}</p>}
        <button type="submit" className="mobile-robot-primary mobile-robot-submit" disabled={!file || pending}>
          {pending ? 'Analizuję CV…' : 'Przygotuj szkic oferty'} <ArrowRight size={18} />
        </button>
      </div>
    </form>}

    {isAuth && initialPhase === 'choose' && <button className="mobile-robot-back" type="button" disabled={pending}
      onClick={() => go(phase === 'register' ? 'login' : 'register')}>{phase === 'register' ? 'Mam już konto' : 'Chcę założyć konto'}</button>}
    {isAuth && initialPhase !== 'choose' && <AppLink className="mobile-robot-back" href={
      '/mobile/' + (phase === 'register' ? 'logowanie' : 'rejestracja') + (destination ? '?dalej=' + encodeURIComponent(destination) : '')
    }>{phase === 'register' ? 'Mam już konto' : 'Chcę założyć konto'}</AppLink>}
  </main>
}
