// Identical SVG path topology allows continuous interpolation, even mid-transition.
export const poses = {
 neutral: [ [281,114,303,114,136,7], [337,114,359,114,136,7], [281,105,292,104,303,105], [337,105,348,104,359,105], [311,145,320,154,329,145,320,151] ],
 happy: [ [278,108,306,108,138,10], [334,108,362,108,138,10], [279,102,292,91,305,102], [335,102,348,91,361,102], [306,143,320,143,334,143,320,169] ],
 excited: [[277,106,307,106,137,10],[333,106,363,106,137,10],[278,99,292,85,306,99],[334,99,348,85,362,99],[301,142,320,149,339,142,320,174]],
 sad: [ [280,118,303,109,136,6], [337,109,360,118,136,6], [279,110,291,105,303,101], [337,101,349,105,361,110], [310,154,320,139,330,154,320,141] ]
};
export type Mood = keyof typeof poses
export const clonePose = (pose: number[][]) => pose.map(path => [...path]);
export function paths(p: number[][]) {
 const eye=([l,t,r,u,b,k]: number[])=>`M${l+k} ${t} Q${l} ${t} ${l} ${t+k} L${l} ${b-k} Q${l} ${b} ${l+k} ${b} L${r-k} ${b} Q${r} ${b} ${r} ${b-k} L${r} ${u+k} Q${r} ${u} ${r-k} ${u} Z`;
 const brow=([a,b,c,d,e,f]: number[])=>`M${a} ${b} Q${c} ${d} ${e} ${f}`;
 const mouth=([a,b,c,d,e,f,g,h]: number[])=>`M${a} ${b} Q${c} ${d} ${e} ${f} Q${g} ${h} ${a} ${b} Z`;
 return [eye(p[0]),eye(p[1]),brow(p[2]),brow(p[3]),mouth(p[4])];
}
