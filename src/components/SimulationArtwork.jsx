import { range } from "../utils/arcadeSimulation.js";

function Block({ x, y, w = 46, h = 28, fill, label, on = true }) {
  return <g transform={"translate("+x+","+y+")"}>
    <rect y="6" width={w} height={h} rx="7" fill="#0a1428" stroke={on ? "currentColor" : "#6b8ab5"}/>
    <rect y="3" width={w} height={h} rx="7" fill={on ? "currentColor" : "#718fba"}/>
    <rect width={w} height={h} rx="7" fill={fill} stroke={on ? "white" : "#95aed0"}/>
    <text x={w/2} y={h/2+5} textAnchor="middle" fill={on ? "#0a1e38" : "#e7f0ff"}>{label}</text>
  </g>;
}

function Disk({ x, y, lit, cap, count = 3 }) {
  return <g transform={"translate("+x+","+y+")"}>
    {range(count).map(i => <g transform={"translate(0,"+(-17*i)+")"} key={i}>
      <path d="M-45 0v13a45 16 0 0 0 90 0V0" fill="#152440" stroke="currentColor"/>
      <ellipse rx="45" ry="16" fill={i === count-1 ? lit : cap} stroke="#cce4ff"/>
      <circle cx="29" cy="18" r="2.1" fill="currentColor"/>
      <circle cx="22" cy="20" r="2.1" fill="#cde9ff"/>
    </g>)}
    <ellipse cy={-17*(count-1)} rx="19" ry="6" fill="#233653" stroke="white"/>
  </g>;
}

function Wire({ d }) {
  return <>
    <path d={d} stroke="#0c182c" strokeWidth="9" fill="none"/>
    <path d={d} stroke="currentColor" strokeWidth="3" fill="none"/>
    <path d={d} stroke="white" strokeWidth="2" strokeDasharray="4 13" className="arc-pulse" fill="none"/>
  </>;
}

export default function SimulationArtwork({ id }) {
  const lit = "url(#"+id+"-lit)", cap = "url(#"+id+"-cap)";
  const tile = (x,y,label,on=true,w,h) =>
    <Block key={x+"-"+y} {...{ x,y,label,on,w,h }} fill={on ? lit : cap}/>;
  const stack = (x,y,count) => <Disk {...{ x,y,lit,cap,count }}/>;
  switch (id) {
    case "dispatch":
      return <>
        <Wire d="M130 48H165L189 75H290 M130 109H165L189 75"/>
        {[0,1,2].map(i => tile(94,31+i*31,"P"+(i+1),i===1,50,22))}
        {[0,1,2,3,4].map(i => <path key={i} d={"M"+(198+i*12)+" 31v90M178 "+(51+i*12)+"h89"} stroke="#abf7f2" strokeWidth="5" strokeLinecap="round"/>)}
        {tile(185,38,"CPU",true,74,65)}
        <path d="M278 75h12l5 -18 9 36 7 -18h18" fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round"/>
      </>;
    case "paging":
      return <>
        <Wire d="M210 40V71H130V102M210 71H290V102M210 66V102"/>
        {tile(179,18,"4",true,62,32)}
        {[2,5,9].map((n,i) => tile(99+80*i,87,n,i===1,62,32))}
      </>;
    case "seek":
      return <>
        <g transform="translate(209 78) scale(1.88 1.68)">{stack(0,0,2)}</g>
        <path d="M308 53L202 46L301 81Z" fill={cap} stroke="#cfddff" strokeWidth="2"/>
        <circle cx="303" cy="67" r="12" fill={lit} stroke="#fff"/>
        <circle cx="221" cy="49" r="4" fill="#fff"/>
      </>;
    case "allocation":
      return <g transform="translate(39 -5) skewY(-6)">
        {[0,1,2].map(i => <g key={i} transform={"translate(0,"+(56+i*33)+")"}>
          {tile(56,0,"ABC"[i],false,34,22)}
          {tile(98,0,[24,48,16][i],true,[81,144,48][i],22)}
          {tile([185,248,152][i],0,"",false,[98,35,131][i],22)}
        </g>)}
      </g>;
    case "banker":
      return <>
        {[0,1,2].map(i => <g key={i} transform={"translate("+(132+i*77)+" 108)"}>
          {range([3,5,2][i]).map(j => <g key={j} transform={"translate(0,"+(-j*15)+")"}>
            <path d="M-30 0V12L0 26 30 12V0" fill="#263758" stroke="currentColor"/>
            <path d="M-30 0L0 -14 30 0 0 14Z" fill={j===i+1?lit:cap} stroke="currentColor"/>
          </g>)}
        </g>)}
      </>;
    case "translation":
      return <>
        <Wire d="M123 45L291 106M123 106L291 45"/>
        {tile(93,27,"P0",true,57,31)}{tile(93,88,"P1",false,57,31)}
        {tile(270,27,"F2",false,57,31)}{tile(270,88,"F5",true,57,31)}
        {tile(184,59,"+",true,52,33)}
      </>;
    case "joins":
      return <>
        <Wire d="M138 44L282 79L138 110M138 78L282 44"/>
        {[0,1,2].map(i => tile(98,28+34*i,["Ira","Dev","Rio"][i],i===1,60,24))}
        {[0,1,2].map(i => tile(261,28+34*i,"O"+(i+1),!i,60,24))}
      </>;
    case "groups":
      return <>
        {[44,70,92,55].map((h,i) => tile(95+i*43,119-h,"",i===2,31,h))}
        {tile(277,57,"Σ",true,51,50)}
        <path d="M80 67h194" stroke="white" opacity=".8" strokeDasharray="5 6" strokeWidth="2"/>
      </>;
    case "indexScan":
      return <>
        <Wire d="M210 40V68H125V97H295V68H210V97"/>
        {tile(168,18,"24 · 52",true,84,31)}
        {[12,33,56].map((n,i) => tile(91+i*85,89,n+" "+(n+5),i===1,68,31))}
      </>;
    case "locks":
      return <>
        <Wire d="M136 50H283L210 118Z"/>
        {tile(104,28,"T1",true,56,34)}{tile(260,28,"T2",false,56,34)}{tile(182,96,"T3",false,56,30)}
        <path d="M199 64V49a11 11 0 0 1 22 0v15" fill="none" stroke="white" strokeWidth="5"/>
        {tile(190,56,"•",true,40,22)}
      </>;
    case "recovery":
      return <>
        <Wire d="M155 47H242M155 104H242"/>
        {stack(151,98,4)}
        {[0,1,2].map(i => tile(225,28+33*i,["#1  +7","#2  −4","#3  +9"][i],i===1,91,24))}
      </>;
    case "closure":
      return <>
        <Wire d="M120 75L210 38 298 75 210 112Z M210 38V112"/>
        {tile(95,58,"A")}{tile(187,20,"B")}{tile(277,58,"C",false)}{tile(187,94,"D",false)}
      </>;
  }
}
