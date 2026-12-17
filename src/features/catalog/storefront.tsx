import { useState } from 'react'
import { Pause, Play } from 'lucide-react'
import './storefront.css'

function Plant({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <path fill="#21816a" d="M0 0Q-45-28-39-54Q-11-50 0-9Q-8-64 7-79Q28-51 8-5Q16-46 44-45Q48-24 0 0Z"/>
    <path fill="#83ba57" d="M1 0Q-27-15-24-35Q-4-30 1 0M4 0Q7-29 31-29Q28-9 4 0"/>
    <path fill="#df6749" d="M-22-6H24L18 24Q17 28 12 28H-12Q-17 28-18 24Z"/>
    <rect x="-26" y="-9" width="53" height="10" rx="4" fill="#ff9961"/>
  </g>
}

function Shelf({ y }: { y: number }) {
  return <g transform={`translate(351 ${y})`}>
    {['#f69b42','#f8d96e','#75c6ad','#ec705c','#ffce61'].map((fill,i)=>
      <g key={fill} transform={`translate(${i*17} ${i%2*4})`}>
        <rect y="1" width="13" height={25-i%2*4} rx="3" fill={fill}/>
        <path d="M2 0H11M3 12H10" stroke="#fff1c7" strokeWidth="3"/>
      </g>)}
    <rect x="-5" y="26" width="93" height="6" fill="#dda067"/>
  </g>
}

export function Storefront() {
  const [paused,setPaused]=useState(false)
  return <div className={'shop-scene'+(paused?' paused':'')}>
    <svg viewBox="0 0 510 338" aria-hidden="true" focusable="false" strokeLinecap="round" strokeLinejoin="round">
      <defs>
        <linearGradient id="shop-sun" x2="0" y2="1"><stop stopColor="#ffe6a2"/><stop offset="1" stopColor="#ffbd70"/></linearGradient>
        <linearGradient id="shop-wall" x2="0" y2="1"><stop stopColor="#fff1cd"/><stop offset="1" stopColor="#f3ba76"/></linearGradient>
      </defs>
      <circle cx="165" cy="106" r="83" fill="url(#shop-sun)"/>
      <path fill="#fff" opacity=".78" d="M26 98Q26 84 44 83Q56 48 89 75Q111 70 118 88Q131 86 136 98ZM330 45Q337 32 354 34Q376 5 396 31Q420 25 426 45Z"/>
      <path fill="#85c6a3" d="M17 283Q6 222 62 231Q69 189 109 201Q137 194 169 259L420 237Q431 155 474 179Q493 190 475 221Q514 226 488 281Z"/>
      <ellipse cx="263" cy="295" rx="230" ry="21" fill="#37876e" opacity=".21"/>
      <rect x="206" y="88" width="252" height="206" rx="9" fill="url(#shop-wall)"/>
      <rect x="222" y="116" width="219" height="104" rx="6" fill="#244d45"/>
      <Shelf y={132}/><Shelf y={171}/>
      <rect x="235" y="30" width="194" height="54" rx="15" fill="#144b40" stroke="#fff2c9" strokeWidth="5"/>
      <text x="332" y="64" fill="#fff4cd" fontWeight="850" fontSize="24" textAnchor="middle" letterSpacing="2">ISAH STORE</text>
      <path d="M201 86Q201 75 212 75H450Q461 75 461 86L478 114H184Z" fill="#fff2cb"/>
      {Array.from({length:7},(_,i)=><g key={i} fill={i%2?'#fff2cb':'#f16e53'}>
        <path d={`M${205+i*36} 77h36L${226+i*42} 113h-42Z`}/>
        <path d={`M${184+i*42} 111h42v5a21 17 0 0 1-42 0Z`}/>
      </g>)}
      <g className="seller">
        <circle cx="314" cy="135" r="20" fill="#362f3b"/>
        <rect x="260" y="126" width="68" height="77" rx="32" fill="#382f38"/>
        <path fill="#ffb849" d="M249 219Q250 184 297 183Q337 185 342 219Z"/>
        <path fill="#58b79a" d="M272 189H282V200H309V188H319V219H272Z"/>
        <rect x="264" y="137" width="56" height="55" rx="26" fill="#d9895b"/>
        <path d="M261 155Q256 123 291 125Q327 125 322 162Q298 156 292 139Q283 153 261 155" fill="#382f38"/>
        <path d="M275 164v3M297 164v3" stroke="#382f38" strokeWidth="5"/>
        <path d="M282 175q5 5 11-1" fill="none" stroke="#783d36" strokeWidth="2.5"/>
        <circle cx="306" cy="172" r="4" fill="#f17560"/>
        <path className="seller-arm" d="M266 199L245 207L222 190" stroke="#d9895b" strokeWidth="15" fill="none"/>
      </g>
      <path d="M210 219H454V286H210Z" fill="#258673"/>
      {Array.from({length:10},(_,i)=><path key={i} d={`M${221+i*24} 228v49`} stroke="#197260" strokeWidth="4"/>)}
      <rect x="194" y="211" width="271" height="14" rx="6" fill="#ffdc9f"/>
      <rect x="200" y="283" width="264" height="12" rx="5" fill="#16564c"/>
      <Plant x={449} y={269} scale={.9}/><Plant x={54} y={267} scale={.72}/>
      <g className="buyer">
        <path d="M124 239L112 289M145 238L156 288" stroke="#b76845" strokeWidth="17"/>
        <path fill="#293d57" d="M102 214H162L164 255L137 257L133 237L129 257L100 254Z"/>
        <path d="M101 285H120L137 294Q138 300 130 300H100ZM146 285H164L181 294Q182 300 174 300H146Z" fill="#fff8e2" stroke="#264e46" strokeWidth="3"/>
        <path d="M114 189Q87 195 91 230" stroke="#bd724e" strokeWidth="15" fill="none"/>
        <path d="M98 225L107 183Q118 171 135 173Q151 173 164 190L166 225Q128 234 98 225" fill="#ffb930"/>
        <path d="M113 191L149 226" stroke="#80503c" strokeWidth="6"/>
        <rect x="134" y="211" width="34" height="25" rx="8" fill="#c65540"/>
        <g className="buyer-head">
          <circle cx="119" cy="143" r="36" fill="#332c3d"/>
          <path fill="#c98055" d="M113 126H162V145L171 153L163 157Q163 179 144 181H135V186Q120 188 118 175L110 164Z"/>
          <path d="M104 159Q93 152 94 131Q103 93 152 111Q175 116 168 135Q152 139 139 127Q138 146 123 148L121 161Z" fill="#332c3d"/>
          <circle cx="115" cy="156" r="9" fill="#c98055"/>
          <path d="M147 146v4" stroke="#322738" strokeWidth="5"/>
          <path d="M150 163q5 4 10-1" stroke="#75342e" strokeWidth="2.5" fill="none"/>
          <ellipse cx="138" cy="159" rx="7" ry="4" fill="#ea785a"/>
          <path d="M89 127Q91 91 133 99Q155 102 161 123Z" fill="#e75f47"/>
          <path d="M92 125Q143 115 181 121" stroke="#fc855c" strokeWidth="9"/>
        </g>
        <path className="buyer-arm" d="M154 193Q164 209 178 201L207 187" stroke="#c98055" strokeWidth="15" fill="none"/>
      </g>
      <g className="payment-coin">
        <circle cx="213" cy="181" r="11" fill="#ffcc45" stroke="#fff0ad" strokeWidth="3"/>
        <text x="213" y="186" textAnchor="middle" fontSize="13" fontWeight="900" fill="#975118">₱</text>
      </g>
      <g className="grocery-bag">
        <path d="M225 170q10-37 21 0" stroke="#79482d" strokeWidth="4" fill="none"/>
        <path d="M223 176q-16-32 0-30q14 0 8 30M239 174q4-38 17-27q9 11-17 27" fill="#86b95a"/>
        <rect x="234" y="142" width="11" height="40" rx="5" fill="#ffaf55" transform="rotate(10 239 161)"/>
        <path d="M213 164H258L254 210H217Z" fill="#ffdda4"/>
        <path d="M248 164H258L254 210H243Z" fill="#e9a263"/>
        <path d="M224 177q10 17 18 0" stroke="#b66a41" strokeWidth="3" fill="none"/>
      </g>
      <path className="purchase-heart" fill="#e65350" d="M192 152C159 132 187 118 192 134C204 115 224 135 192 152"/>
    </svg>
    <button type="button" className="scene-control" onClick={()=>setPaused(!paused)} aria-label={paused?'Play shopping animation':'Pause shopping animation'}>
      {paused?<Play size={16}/>:<Pause size={16}/>}
    </button>
  </div>
}
