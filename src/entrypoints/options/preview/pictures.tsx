/** The pictures of the sample video and of the covers beside it: drawn here, taken from nowhere. */

/** A bowl of noodles under a lamp. */
export function NoodlePicture() {
  return (
    <svg class="sp-picture" viewBox="0 0 480 270" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="np-wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#173f4d" />
          <stop offset="1" stop-color="#2f7076" />
        </linearGradient>
        <linearGradient id="np-light" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#ffdf9a" stop-opacity=".5" />
          <stop offset="1" stop-color="#ffdf9a" stop-opacity=".05" />
        </linearGradient>
        <linearGradient id="np-soup" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#f2b04c" />
          <stop offset="1" stop-color="#d98428" />
        </linearGradient>
        <clipPath id="np-bowl">
          <path d="M112 150c4 62 52 96 128 96s124-34 128-96z" />
        </clipPath>
        <clipPath id="np-inside">
          <ellipse cx="240" cy="150" rx="118" ry="30" />
        </clipPath>
      </defs>
      <rect width="480" height="270" fill="url(#np-wall)" />
      <path d="M0 62h118v7H0zM392 92h88v7h-88z" fill="#123440" />
      <path d="M14 30h20v32H14zM42 20h15v42H42zM66 36h24v26H66zM404 62h22v30h-22zM434 52h13v40h-13z" fill="#1d5160" />
      <path d="M14 30h20v7H14zM66 36h24v6H66zM404 62h22v7h-22z" fill="#2a6573" />
      <path d="M214 44h52l108 170H106z" fill="url(#np-light)" />
      <path d="M239 0h2v26h-2z" fill="#0c242d" />
      <path d="M210 46c2-14 14-22 30-22s28 8 30 22z" fill="#e4552f" />
      <path d="M250 25c11 3 18 10 20 21h-14c0-9-2-16-6-21z" fill="#bd4022" />
      <path d="M0 206h480v64H0z" fill="#a85c34" />
      <path d="M0 206h480v7H0z" fill="#c9774a" />
      <ellipse cx="252" cy="244" rx="150" ry="15" fill="#7c3f22" />
      <path d="M150 128l20-62h44l8 62z" fill="#1c3b2c" />
      <path d="M196 66h18l8 62h-20z" fill="#142c21" />
      <path d="M330 44 268 146M352 52 282 150" stroke="#5b2f1b" stroke-width="7" stroke-linecap="round" />
      <path d="M330 44 268 146" stroke="#7c4529" stroke-width="2.5" stroke-linecap="round" />
      <g clip-path="url(#np-bowl)">
        <path d="M100 146h280v110H100z" fill="#f6efe3" />
        <path d="M100 176h280v26H100z" fill="#d8432c" />
        <path d="M286 140h100v110H266c18-30 24-66 20-110z" fill="#2b1a12" opacity=".14" />
      </g>
      <path d="M200 240h80l-6 12h-68z" fill="#d9cfbf" />
      <ellipse cx="240" cy="150" rx="130" ry="36" fill="#fffaf1" />
      <ellipse cx="240" cy="151" rx="118" ry="30" fill="url(#np-soup)" />
      <g clip-path="url(#np-inside)" fill="none" stroke-linecap="round">
        <path
          d="M122 158c24-18 44 10 70-6s40-16 62-2 40 12 62-4 32-8 46 2M130 172c26-14 50 8 78-6s50-6 74 4 44 2 66-10M150 142c22-10 38 6 60-4s42-10 62-2"
          stroke="#c97a22"
          stroke-width="9"
        />
        <path
          d="M122 156c24-18 44 10 70-6s40-16 62-2 40 12 62-4 32-8 46 2M130 170c26-14 50 8 78-6s50-6 74 4 44 2 66-10M150 140c22-10 38 6 60-4s42-10 62-2"
          stroke="#ffe0a1"
          stroke-width="5.5"
        />
      </g>
      <ellipse cx="296" cy="150" rx="29" ry="15" fill="#fffdf8" />
      <ellipse cx="296" cy="149" rx="14" ry="7.6" fill="#ff9f1c" />
      <ellipse cx="292" cy="147" rx="5" ry="2.4" fill="#ffc766" />
      <ellipse cx="180" cy="156" rx="21" ry="10.5" fill="#fffdf8" />
      <path d="M170 156c0-6 20-6 20 0s-14 6-14 1 8-3 8 0" fill="none" stroke="#f2608f" stroke-width="2.6" stroke-linecap="round" />
      <path d="M228 142h8v4h-8zM244 166h7v4h-7zM214 170h7v4h-7zM262 138h6v4h-6zM232 158h6v4h-6z" fill="#4f9a3e" />
      <g class="steam" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".34">
        <path d="M206 118c-10-14 10-20 0-36" />
        <path d="M244 112c-10-16 10-22 0-40" />
        <path d="M282 118c-10-14 10-20 0-36" />
      </g>
    </svg>
  );
}

/** The covers of three other videos. */
export function Cover({ kind }: { kind: 'city' | 'hills' | 'sea' }) {
  if (kind === 'city') {
    return (
      <svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path fill="#232048" d="M0 0h160v90H0z" />
        <circle cx="122" cy="24" r="12" fill="#ffd98b" />
        <path fill="#38326e" d="M0 44h22V30h22v18h16V22h26v28h14V38h24v16h36v36H0z" />
        <path fill="#16132f" d="M0 62h30V48h20v20h24V52h22v22h26V58h20v12h18v20H0z" />
        <path fill="#ffcf6b" d="M36 54h4v4h-4zM36 64h4v4h-4zM80 58h4v4h-4zM88 66h4v4h-4zM128 64h4v4h-4zM8 70h4v4H8zM56 74h4v4h-4z" />
      </svg>
    );
  }
  if (kind === 'hills') {
    return (
      <svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <path fill="#f7b267" d="M0 0h160v90H0z" />
        <circle cx="54" cy="38" r="15" fill="#fff0cf" />
        <path fill="#e2703a" d="M0 56l34-24 30 20 34-30 62 40v28H0z" />
        <path fill="#9c3d2b" d="M0 70l44-20 40 20 36-16 40 18v18H0z" />
        <path fill="#5a2320" d="M0 82l60-12 50 10 50-8v18H0z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <path fill="#8fd3e8" d="M0 0h160v90H0z" />
      <path fill="#fff" opacity=".85" d="M18 22h34a7 7 0 0 0 0-14 11 11 0 0 0-20-2 9 9 0 0 0-14 16z" />
      <path fill="#1f7fb0" d="M0 48h160v42H0z" />
      <path fill="#fff" d="M92 56V18l26 34z" />
      <path fill="#f05a3c" d="M88 56V26L70 52z" />
      <path fill="#5b2f1b" d="M66 58h56l-10 11H76z" />
      <path fill="#3fa0cc" d="M0 74h160v16H0z" />
    </svg>
  );
}
