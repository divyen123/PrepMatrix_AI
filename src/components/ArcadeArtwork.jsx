import SimulationArtwork from "./SimulationArtwork";

// Small vector scenes keep the game library independent of WebGL and of the
// lifetime of the active board's renderer.
const covers = {
  bst: {
    nodes: [[210,29,42],[149,72,18],[271,72,65],[113,116,9],[185,116,25],[241,116,51],[307,116,"+"]],
    links: [[0,1],[0,2],[1,3],[1,4],[2,5],[2,6]], lit: [0,2,6],
  },
  heap: {
    nodes: [[210,31,3],[166,70,7],[254,70,8],[119,111,16],[179,111,12],[241,111,9],[301,111,15]],
    links: [[0,1],[0,2],[1,3],[1,4],[2,5],[2,6]], lit: [0,1,4],
  },
  trie: {
    nodes: [[112,79,"C"],[174,79,"A"],[246,36,"T"],[246,79,"R"],[246,122,"P"],[309,56,"D"]],
    links: [[0,1],[1,2],[1,3],[1,4],[3,5]], lit: [0,1,3,5],
  },
  hash: {
    nodes: Array.from({ length: 8 }, (_, i) => {
      const t = i * Math.PI / 4;
      return [210 + 111 * Math.sin(t), 76 - 47 * Math.cos(t), [8,17,2,11,"+",21,6,7][i]];
    }),
    links: Array.from({ length: 8 }, (_, i) => [i, (i+1)%8]), lit: [2,3,4],
  },
  bfs: {
    nodes: [[210,75,"A"],[150,36,"B"],[129,101,"C"],[255,36,"D"],[265,117,"F"],[314,73,"G"],[93,61,"E"]],
    links: [[0,1],[0,2],[0,3],[0,4],[1,6],[1,2],[2,6],[3,5],[4,5]], lit: [0,1,2,3,4],
  },
  union: {
    nodes: [[126,56,"A"],[192,92,"B"],[297,51,"C"]],
    links: [[0,1],[1,2]], lit: [0,1],
  },
};

function Platform({ id, label, on }) {
  const fill = "url(#" + id + (on ? "-lit)" : "-cap)");
  const accent = on ? "currentColor" : "#6484ac";
  const square = id === "trie" || id === "heap";
  return <>
    <ellipse cy="14" rx="24" ry="9" fill="#05091a" opacity=".62"/>
    {square ? <>
      <rect x="-19" y="-12" width="38" height="32" rx="7" fill="#101735" stroke={accent}/>
      <rect x="-19" y="-15" width="38" height="31" rx="7" fill={accent}/>
      <rect x="-19" y="-19" width="38" height="31" rx="7" fill={fill} stroke={on ? "#efffff" : "#9fb3da"}/>
      <path d="M-12 -16 h24" stroke="#fff" opacity=".42"/>
    </> : <>
      <path d="M-21 -1v11a21 10 0 0 0 42 0v-11" fill="#101f3b" stroke={accent}/>
      <ellipse cy="5" rx="21" ry="13" fill={accent}/>
      <ellipse cy="2" rx="21" ry="13" fill="#15243e"/>
      <ellipse cy="-3" rx="21" ry="14" fill={fill} stroke={on ? "#fff" : "#a0b5d8"}/>
      <path d="M-16 -9 Q0 -20 16 -9" fill="none" stroke="#fff" opacity=".48"/>
    </>}
    <text textAnchor="middle" y="2" fill={on ? "#0a2034" : "#e2eeff"} fontSize="15" fontWeight="800">{label}</text>
  </>;
}

function Island({ on, label }) {
  return <>
    <path d="M-42 0V17L-13 33L12 36L41 15V0" fill="#13223b" stroke="#60748c"/>
    <path d="M-42 0L-19 -17L12 -18L41 0L12 21L-13 18Z" fill="#25524b" stroke="currentColor"/>
    <path d="M-42 7L-13 25L12 28L41 7" fill="none" stroke="#80ceb1" strokeWidth="2"/>
    {[-21,20].map((x,i)=><g key={i} transform={"translate("+x+",0)"}>
      <path d="M0 5V-10" stroke="#e5cca8" strokeWidth="3"/>
      <path d="M-8 -3L0 -24L8 -3L0 0Z" fill="currentColor"/>
      <path d="M0 0V-24L8 -3Z" fill="#468069"/>
    </g>)}
    <path d="M0 8V-35" stroke="#cdedff" strokeWidth="3"/>
    <path d="M1 -35H25L20 -26L25 -17H1Z" fill={on ? "currentColor" : "#aec3ee"}/>
    <text x="7" y="-22" fontSize="13" fontWeight="800" fill="#08172b">{label}</text>
  </>;
}

export default function ArcadeArtwork({ id }) {
  const { nodes, links, lit } = covers[id] ?? { nodes: [], links: [], lit: [] };
  return <svg className="arc-art" viewBox="0 0 420 154" aria-hidden="true">
    <defs>
      <linearGradient id={id+"-lit"} x2=".24" y2="1">
        <stop stopColor="white"/><stop offset=".44" stopColor="currentColor"/><stop offset="1" stopColor="currentColor" stopOpacity=".78"/>
      </linearGradient>
      <linearGradient id={id+"-cap"} x2=".24" y2="1">
        <stop stopColor="#6685aa"/><stop offset="1" stopColor="#203453"/>
      </linearGradient>
      <pattern id={id+"-grid"} width="64" height="32" patternUnits="userSpaceOnUse">
        <path d="M0 16L32 0L64 16L32 32Z" fill="none" stroke="currentColor" strokeOpacity=".12"/>
      </pattern>
    </defs>
    <path d="M0 81L210 -6L420 81V154H0Z" fill={"url(#"+id+"-grid)"}/>
    {!covers[id] && <SimulationArtwork id={id}/>}
    {id === "hash" && <text x="210" y="87" textAnchor="middle" fill="currentColor" fontWeight="900" fontSize="32">%</text>}
    {id === "bfs" && [46,66,92].map(r => <ellipse key={r} cx="210" cy="78" rx={r*1.66} ry={r} stroke="currentColor" fill="none" opacity=".32" strokeDasharray="3 7"/>)}
    {links.map(([a,b]) => {
      const [x,y] = nodes[a], [tx,ty] = nodes[b];
      const d = "M"+x+" "+(y+6)+"L"+tx+" "+(ty+6);
      return <g key={a+"-"+b}>
        <path d={d} stroke="#101b2d" strokeWidth="10"/>
        <path d={d} stroke={lit.includes(b) ? "currentColor" : "#708cb3"} strokeWidth="4"/>
        <path d={d} stroke="#fbfcff" strokeWidth="2" strokeDasharray="5 14" className="arc-pulse"/>
      </g>;
    })}
    {nodes.map(([x,y,label],i) => <g key={i} transform={"translate("+x+","+y+")"}>
      {id === "union" ? <Island on={lit.includes(i)} label={label}/> : <Platform {...{ id,label }} on={lit.includes(i)}/>}
    </g>)}
  </svg>;
}
