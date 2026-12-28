/**
 * The five kinds of problem as moments on one street. They share a ground line,
 * so that side by side they read as one road, cut open.
 *
 * Decoration: the name of the problem always stands next to the picture. The
 * `a-` parts move while the card around them is pointed at (see index.css).
 * The city map shows the `close` views from public/app/v1/<kind>.svg.
 */
import { kindOf } from './kinds';

const SCENES: Record<string, { close: string; art: JSX.Element }> = {
  road: {
    close: '58 14 208 208',
    art: (
      <><rect x="-240" width="800" height="340" fill="#FF8FB2"/>
      <g fill="#F7A9C3" opacity="1"><path d="M-150 215V122H-108V92H-72V215ZM-60 215V148H-46V128H4V104H46V215ZM58 215V140H92V215ZM226 215V118H262V92H296V215ZM304 215V136H352V215ZM366 215V104H400V126H438V215Z"/>
      </g><path d="M-240 222H560V380H-240Z" fill="#0B5A3C"/>
      <g fill="#0F6B49"><circle cx="28" cy="262" r="5"/><circle cx="292" cy="250" r="4"/><circle cx="70" cy="246" r="3"/><circle cx="246" cy="268" r="6"/><circle cx="196" cy="250" r="3"/>
      </g><path d="M-240 215H560V233H-240Z" fill="#08231A"/><path d="M150 214H262C258 226 252 230 246 234C236 246 178 248 166 236C158 232 154 226 150 214Z" fill="#FF8FB2"/><path d="M155 224H257C252 230 250 232 246 234C236 246 178 248 166 236C160 232 157 229 155 224Z" fill="#A9D2F0"/><path d="M142 215l8 0 4 9-6 8 5 9M270 215l-9 1-3 8 7 7" stroke="#9DB79A" strokeWidth="2.5" fill="none"/>
      <g transform="translate(6 19) rotate(9 112 196)">
      <g className="a-bump"><circle cx="112" cy="196" r="19" fill="#08231A"/><circle cx="112" cy="196" r="8" fill="#C6D6C0"/><circle cx="200" cy="196" r="19" fill="#08231A"/><circle cx="200" cy="196" r="8" fill="#C6D6C0"/><path d="M196 196L183 140" stroke="#08231A" strokeWidth="7" strokeLinecap="round"/><path d="M88 176C88 156 104 148 124 148H146C152 148 155 152 155 158V178H172C176 178 177 175 176 170L170 142C169 136 172 133 177 133H182C187 133 190 136 191 141L199 174C201 184 196 190 186 190H140C134 176 122 170 110 172C102 173 96 177 92 184Z" fill="#FFFFFF"/><path d="M182 176C190 168 206 168 216 178L212 184C204 177 194 178 188 184Z" fill="#F2709C"/><path d="M96 162C100 156 110 153 122 153H140V160H112C104 160 99 163 96 168Z" fill="#C6D6C0"/><path d="M92 147C92 141 97 138 104 138H146C152 138 155 142 155 148H92Z" fill="#08231A"/><circle cx="190" cy="140" r="7" fill="#FF8FB2"/><path d="M172 124L186 128L196 122" stroke="#08231A" strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round"/><path d="M183 140L182 126" stroke="#08231A" strokeWidth="6"/><path d="M124 134L160 140L158 176" stroke="#08231A" strokeWidth="15" fill="none" strokeLinecap="round" strokeLinejoin="round"/><path d="M152 178H172" stroke="#7A4B34" strokeWidth="9" strokeLinecap="round"/><path d="M110 138C106 112 112 88 130 84C142 82 148 92 147 104L142 140Z" fill="#F2709C"/><path d="M132 98C142 114 154 122 176 122" stroke="#D9517F" strokeWidth="12" fill="none" strokeLinecap="round"/><circle cx="178" cy="122" r="6.5" fill="#7A4B34"/><path d="M130 78h16v14h-14z" fill="#7A4B34"/><path d="M120 64C120 48 131 39 145 39C160 39 169 50 168 64L166 71H148V82H132C124 80 120 73 120 64Z" fill="#0B5A3C"/><path d="M148 57H169L167 73C163 78 156 80 148 78Z" fill="#08231A"/>
      </g>
      </g>
      <g className="a-splash" stroke="#A9D2F0" strokeWidth="7" strokeLinecap="round"><path d="M238 212l14-22M250 217l24-14M228 206l4-20"/>
      </g>
      <g className="a-drop" fill="#A9D2F0"><circle cx="262" cy="180" r="5"/><circle cx="284" cy="194" r="4"/><circle cx="236" cy="172" r="4"/>
      </g><path d="M40 118h34M28 140h30M48 162h22" stroke="#FFFFFF" strokeWidth="6" strokeLinecap="round" className="a-wind"/>
      </>
    ),
  },
  water: {
    close: '30 14 208 208',
    art: (
      <><rect x="-240" width="800" height="340" fill="#E7EFE2"/>
      <g fill="#C6D6C0" opacity="1"><path d="M-150 215V122H-108V92H-72V215ZM-60 215V148H-46V128H4V104H46V215ZM58 215V140H92V215ZM226 215V118H262V92H296V215ZM304 215V136H352V215ZM366 215V104H400V126H438V215Z"/>
      </g><path d="M-240 222H560V380H-240Z" fill="#0B5A3C"/>
      <g fill="#0F6B49"><circle cx="28" cy="262" r="5"/><circle cx="292" cy="250" r="4"/><circle cx="70" cy="246" r="3"/><circle cx="246" cy="268" r="6"/><circle cx="196" cy="250" r="3"/>
      </g><path d="M-240 215H560V233H-240Z" fill="#08231A"/><rect x="-240" y="246" width="800" height="24" fill="#C6D6C0"/><path d="M-240 252H560" stroke="#FFFFFF" strokeWidth="4"/><path d="M34 242h14v32H34zM238 242h14v32h-14z" fill="#9DB79A"/><path d="M118 254l6-40h28l6 40z" fill="#A9D2F0"/><path d="M104 252l10 9 8-6 8 10 8-9 9 9 7-8 8 5 10-10z" fill="#08231A"/><path d="M30 215C50 205 240 205 262 215Z" fill="#A9D2F0"/>
      <g fill="none" strokeLinecap="round" className="a-jet"><path d="M136 214C134 140 122 92 88 84C66 80 52 96 50 122" stroke="#C9E4F7" strokeWidth="13"/><path d="M137 214C136 130 132 76 108 58C92 48 74 58 70 80" stroke="#A9D2F0" strokeWidth="13"/><path d="M138 214C139 130 144 78 168 62C186 52 202 64 204 88" stroke="#A9D2F0" strokeWidth="13"/><path d="M139 214C141 142 156 98 190 92C212 90 224 106 224 130" stroke="#C9E4F7" strokeWidth="13"/><path d="M137.500 214V44" stroke="#FFFFFF" strokeWidth="15"/>
      </g>
      <g fill="#A9D2F0" className="a-drop"><circle cx="48" cy="140" r="6"/><circle cx="66" cy="104" r="5"/><circle cx="212" cy="112" r="5"/><circle cx="138" cy="28" r="6"/><circle cx="112" cy="38" r="4"/><circle cx="166" cy="42" r="4"/>
      </g>
      <g transform="translate(-10 0)">
      <g className="a-walk"><path d="M262 178L256 212M272 178L282 210" stroke="#08231A" strokeWidth="11" strokeLinecap="round"/><path d="M250 214h14M276 213h14" stroke="#F2709C" strokeWidth="8" strokeLinecap="round"/><path d="M250 184C250 158 254 140 268 140C282 140 285 158 285 184Z" fill="#F2709C"/><circle cx="268" cy="128" r="11" fill="#7A4B34"/><path d="M256 126c0-9 6-13 13-13s12 5 11 13c-6-5-15-5-24 0z" fill="#08231A"/><path d="M262 154L246 148" stroke="#D9517F" strokeWidth="9" strokeLinecap="round"/><path d="M244 150V84" stroke="#08231A" strokeWidth="4"/><path d="M196 104C200 74 222 60 246 60C272 60 294 76 298 106C290 98 282 98 274 106C266 97 256 97 247 106C238 97 228 97 221 106C213 98 204 97 196 104Z" fill="#0B5A3C" transform="rotate(-9 246 90)"/>
      </g>
      </g>
      </>
    ),
  },
  garbage: {
    close: '30 8 212 212',
    art: (
      <><rect x="-240" width="800" height="340" fill="#C6D6C0"/>
      <g fill="#B4C8AE" opacity="1"><path d="M-150 215V122H-108V92H-72V215ZM-60 215V148H-46V128H4V104H46V215ZM58 215V140H92V215ZM226 215V118H262V92H296V215ZM304 215V136H352V215ZM366 215V104H400V126H438V215Z"/>
      </g><path d="M-240 222H560V380H-240Z" fill="#0B5A3C"/>
      <g fill="#0F6B49"><circle cx="28" cy="262" r="5"/><circle cx="292" cy="250" r="4"/><circle cx="70" cy="246" r="3"/><circle cx="246" cy="268" r="6"/><circle cx="196" cy="250" r="3"/>
      </g><path d="M-240 215H560V233H-240Z" fill="#08231A"/>
      <g transform="translate(-14 0)">
      <g transform="translate(126 122) scale(1.05)"><path d="M-6-52C-14-60-12-66-4-62C0-68 6-68 8-61C15-64 15-58 8-52C24-44 32-26 30-8C29 0 20 2 0 2S-29 0-30-8C-32-26-22-44-6-52Z" fill="#F2709C"/><path d="M-6-51H8" stroke="#FFB9CF" strokeWidth="3.5" strokeLinecap="round"/><path d="M-18-28C-20-20-20-14-18-8M14-36C18-30 20-24 20-18" stroke="#FFB9CF" strokeWidth="3.5" strokeLinecap="round" fill="none"/>
      </g>
      <g transform="translate(176 120) scale(1.15)"><path d="M-6-52C-14-60-12-66-4-62C0-68 6-68 8-61C15-64 15-58 8-52C24-44 32-26 30-8C29 0 20 2 0 2S-29 0-30-8C-32-26-22-44-6-52Z" fill="#08231A"/><path d="M-6-51H8" stroke="#3F5F50" strokeWidth="3.5" strokeLinecap="round"/><path d="M-18-28C-20-20-20-14-18-8M14-36C18-30 20-24 20-18" stroke="#3F5F50" strokeWidth="3.5" strokeLinecap="round" fill="none"/>
      </g>
      <g transform="translate(150 94) scale(0.95)"><path d="M-6-52C-14-60-12-66-4-62C0-68 6-68 8-61C15-64 15-58 8-52C24-44 32-26 30-8C29 0 20 2 0 2S-29 0-30-8C-32-26-22-44-6-52Z" fill="#FFFFFF"/><path d="M-6-51H8" stroke="#C6D6C0" strokeWidth="3.5" strokeLinecap="round"/><path d="M-18-28C-20-20-20-14-18-8M14-36C18-30 20-24 20-18" stroke="#C6D6C0" strokeWidth="3.5" strokeLinecap="round" fill="none"/>
      </g><path d="M88 112H214L204 210H98Z" fill="#0B5A3C"/><rect x="80" y="104" width="142" height="16" rx="8" fill="#0F6B49"/><path d="M116 134l5 62M151 134v62M186 134l-5 62" stroke="#0F6B49" strokeWidth="7" strokeLinecap="round"/><circle cx="112" cy="212" r="9" fill="#08231A"/><circle cx="190" cy="212" r="9" fill="#08231A"/>
      <g transform="translate(70 215) scale(1.05)"><path d="M-6-52C-14-60-12-66-4-62C0-68 6-68 8-61C15-64 15-58 8-52C24-44 32-26 30-8C29 0 20 2 0 2S-29 0-30-8C-32-26-22-44-6-52Z" fill="#08231A"/><path d="M-6-51H8" stroke="#3F5F50" strokeWidth="3.5" strokeLinecap="round"/><path d="M-18-28C-20-20-20-14-18-8M14-36C18-30 20-24 20-18" stroke="#3F5F50" strokeWidth="3.5" strokeLinecap="round" fill="none"/>
      </g>
      <g transform="translate(48 216) scale(0.72)"><path d="M-6-52C-14-60-12-66-4-62C0-68 6-68 8-61C15-64 15-58 8-52C24-44 32-26 30-8C29 0 20 2 0 2S-29 0-30-8C-32-26-22-44-6-52Z" fill="#FF8FB2"/><path d="M-6-51H8" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round"/><path d="M-18-28C-20-20-20-14-18-8M14-36C18-30 20-24 20-18" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" fill="none"/>
      </g>
      <g transform="translate(222 216) scale(0.8)"><path d="M-6-52C-14-60-12-66-4-62C0-68 6-68 8-61C15-64 15-58 8-52C24-44 32-26 30-8C29 0 20 2 0 2S-29 0-30-8C-32-26-22-44-6-52Z" fill="#FFFFFF"/><path d="M-6-51H8" stroke="#9DB79A" strokeWidth="3.5" strokeLinecap="round"/><path d="M-18-28C-20-20-20-14-18-8M14-36C18-30 20-24 20-18" stroke="#9DB79A" strokeWidth="3.5" strokeLinecap="round" fill="none"/>
      </g><path d="M96 214l14-6 8 7zM238 215l6-12 10 4 2 8z" fill="#7A4B34"/>
      <g className="a-hop"><path d="M136 40C128 28 134 14 148 14C158 14 164 21 164 30C176 36 186 46 200 50L176 56C158 60 142 56 136 40Z" fill="#08231A"/><path d="M137 22L120 30L138 33Z" fill="#9DB79A"/><circle cx="146" cy="25" r="2.8" fill="#FFFFFF"/><path d="M152 55l-2 10M162 55l1 10" stroke="#08231A" strokeWidth="3"/>
      </g>
      <g className="a-tail"><path d="M246 176C246 168 252 164 262 164H290C300 164 304 170 303 178L300 190H254C248 188 246 182 246 176Z" fill="#7A4B34"/><path d="M258 186L256 214M268 188L269 214M288 188L286 214M298 184L302 214" stroke="#7A4B34" strokeWidth="7.5" strokeLinecap="round"/><path d="M300 170C312 164 314 152 308 142" stroke="#7A4B34" strokeWidth="6" fill="none" strokeLinecap="round"/><path d="M262 178C252 178 244 184 238 192L226 194C222 194 221 188 225 186L236 176C238 168 246 162 254 164Z" fill="#7A4B34"/><path d="M243 168l1-14 11 11z" fill="#5E3827"/><circle cx="224" cy="190" r="3" fill="#08231A"/>
      </g>
      <g stroke="#08231A" strokeWidth="3" strokeLinecap="round" className="a-drop"><path d="M92 70l5 3M100 52l3 5M206 74l5-3M216 92l5 1"/>
      </g>
      </g>
      </>
    ),
  },
  light: {
    close: '66 22 200 200',
    art: (
      <><rect x="-240" width="800" height="340" fill="#08231A"/>
      <g fill="#0F3A2B"><path d="M-150 215V122H-108V92H-72V215ZM-60 215V148H-46V128H4V104H46V215ZM58 215V140H92V215ZM226 215V118H262V92H296V215ZM304 215V136H352V215ZM366 215V104H400V126H438V215Z"/>
      </g>
      <g fill="#FF8FB2"><path d="M28 136h8v10h-8zM270 124h7v10h-7zM249 152h7v10h-7z"/>
      </g>
      <g fill="#C6D6C0"><circle cx="60" cy="60" r="2"/><circle cx="118" cy="34" r="2.5"/><circle cx="250" cy="52" r="2"/><circle cx="200" cy="76" r="1.8"/><circle cx="86" cy="96" r="1.8"/>
      </g><path d="M270 38a17 17 0 1 0 14 26a14 14 0 0 1-14-26z" fill="#E7EFE2"/><path d="M-240 222H560V380H-240Z" fill="#0B5A3C"/>
      <g fill="#0F6B49"><circle cx="28" cy="262" r="5"/><circle cx="292" cy="250" r="4"/><circle cx="70" cy="246" r="3"/><circle cx="246" cy="268" r="6"/><circle cx="196" cy="250" r="3"/>
      </g><path d="M-240 215H560V233H-240Z" fill="#123D2E"/><path d="M92 215V84C92 62 106 52 128 52H150" stroke="#9DB79A" strokeWidth="9" fill="none" strokeLinecap="round"/><path d="M84 215h16v-22H84z" fill="#9DB79A"/>
      <g className="a-swing"><path d="M146 44H188C194 44 196 48 195 54L193 62H150Z" fill="#9DB79A"/><path d="M154 62H190C188 74 158 74 154 62Z" fill="#3F5F50"/><path d="M162 63l8 6 6-6 7 5" stroke="#08231A" strokeWidth="2.5" fill="none"/>
      </g>
      <g stroke="#FF8FB2" strokeWidth="5" strokeLinecap="round" className="a-spark"><path d="M204 44l12-6M206 58h13M202 72l11 6"/>
      </g><path d="M196 158L98 198V215H150Z" fill="#E7EFE2" className="a-beam" opacity=".92"/><ellipse cx="124" cy="215" rx="34" ry="5" fill="#FFFFFF"/>
      <g><path d="M232 176L226 211M240 176L254 209" stroke="#C6D6C0" strokeWidth="12" strokeLinecap="round"/><path d="M216 213h13M248 212h13" stroke="#FFFFFF" strokeWidth="7" strokeLinecap="round"/><path d="M219 182C218 154 222 134 237 134C252 134 256 154 254 182Z" fill="#F2709C"/><path d="M234 148C226 160 216 162 204 158" stroke="#D9517F" strokeWidth="10" fill="none" strokeLinecap="round"/><circle cx="203" cy="157" r="5.5" fill="#7A4B34"/><rect x="191" y="150" width="9" height="16" rx="2.5" fill="#FFFFFF" transform="rotate(-20 195 158)"/><circle cx="236" cy="119" r="12.5" fill="#7A4B34"/><path d="M223 116C224 104 232 100 241 102C252 104 254 116 249 128C246 122 244 118 240 114C234 116 228 117 223 116Z" fill="#3F5F50"/>
      </g>
      </>
    ),
  },
  sign: {
    close: '88 48 176 176',
    art: (
      <><rect x="-240" width="800" height="340" fill="#E7EFE2"/>
      <g fill="#C6D6C0" opacity="1"><path d="M-150 215V122H-108V92H-72V215ZM-60 215V148H-46V128H4V104H46V215ZM58 215V140H92V215ZM226 215V118H262V92H296V215ZM304 215V136H352V215ZM366 215V104H400V126H438V215Z"/>
      </g><path d="M-240 222H560V380H-240Z" fill="#0B5A3C"/>
      <g fill="#0F6B49"><circle cx="28" cy="262" r="5"/><circle cx="292" cy="250" r="4"/><circle cx="70" cy="246" r="3"/><circle cx="246" cy="268" r="6"/><circle cx="196" cy="250" r="3"/>
      </g><path d="M-240 215H560V233H-240Z" fill="#08231A"/>
      <g transform="translate(28 0)"><path d="M150 213H222V300H150Z" fill="#08231A"/><path d="M142 233H150V300H142ZM222 233H230V300H222Z" fill="#9DB79A"/><path d="M150 292H222V300H150Z" fill="#A9D2F0"/><path d="M206 236v50M216 236v50M206 246h10M206 262h10M206 278h10" stroke="#9DB79A" strokeWidth="3.5"/><path d="M236 215l48-9 2 8-48 9z" fill="#08231A"/><path d="M240 213l42-8" stroke="#9DB79A" strokeWidth="3"/>
      <g className="a-sway"><path d="M190 292C188 240 186 190 192 120" stroke="#7A4B34" strokeWidth="8" fill="none" strokeLinecap="round"/><path d="M188 190L214 156M189 168L166 138M191 140L206 112" stroke="#7A4B34" strokeWidth="5" strokeLinecap="round"/>
      <g fill="#0B5A3C"><ellipse cx="220" cy="148" rx="17" ry="9" transform="rotate(-50 220 148)"/><ellipse cx="212" cy="104" rx="17" ry="9" transform="rotate(-58 212 104)"/><ellipse cx="190" cy="104" rx="18" ry="9" transform="rotate(-96 190 104)"/><ellipse cx="160" cy="130" rx="16" ry="8" transform="rotate(48 160 130)"/><ellipse cx="172" cy="112" rx="15" ry="8" transform="rotate(62 172 112)"/>
      </g><path d="M191 128C212 120 222 138 244 128L240 156C222 164 212 148 191 156Z" fill="#F2709C" className="a-flag"/>
      </g>
      <g className="a-walk"><path d="M96 168L76 208" stroke="#08231A" strokeWidth="13" strokeLinecap="round"/><path d="M100 168L118 188L134 200" stroke="#08231A" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" fill="none"/><path d="M70 212h15M132 206l14-5" stroke="#FFFFFF" strokeWidth="8" strokeLinecap="round"/><path d="M82 176C80 146 84 124 100 124C115 124 118 146 116 176Z" fill="#0B5A3C"/><path d="M100 138C104 154 114 156 128 148" stroke="#0F6B49" strokeWidth="11" fill="none" strokeLinecap="round"/><circle cx="129" cy="147" r="6" fill="#7A4B34"/><rect x="129" y="132" width="9" height="17" rx="2.5" fill="#08231A" transform="rotate(18 133 140)"/><circle cx="104" cy="109" r="13" fill="#7A4B34"/><path d="M90 112C86 98 96 92 107 94C115 95 119 100 117 105C108 103 104 106 102 112L97 122C93 120 91 117 90 112Z" fill="#08231A"/>
      </g>
      </g>
      </>
    ),
  },
};

/** `close` fits a small square or round picture, `wide` a low one; without either the whole scene shows. */
export const Scene = ({ category, close, wide, className = '' }: { category: string; close?: boolean; wide?: boolean; className?: string }) => {
  const scene = SCENES[kindOf(category).id] ?? SCENES.sign;
  return (
    <svg viewBox={close ? scene.close : wide ? '-60 6 440 232' : '0 0 320 340'} preserveAspectRatio="xMidYMax slice" aria-hidden="true" className={`scene block ${className}`}>
      {scene.art}
    </svg>
  );
};
