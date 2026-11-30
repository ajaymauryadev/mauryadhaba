<script lang="ts">
  const arch =
    "M190 9C175 32 157 40 128 43C102 45 89 56 84 76C39 76 14 100 14 136V428C14 461 45 468 87 470C130 472 169 488 190 527C211 488 250 472 293 470C335 468 366 461 366 428V136C366 100 341 76 296 76C291 56 278 45 252 43C223 40 205 32 190 9Z";
</script>

<svg
  class="welcome-arch-art"
  viewBox="0 0 380 540"
  preserveAspectRatio="none"
  aria-hidden="true"
>
  <defs>
    <radialGradient id="welcome-wine">
      <stop stop-color="#7c2147" /><stop offset="1" stop-color="#3e122c" />
    </radialGradient><linearGradient id="arch-gold" x2=".8" y2="1">
      <stop stop-color="#f5bc58" /><stop
        offset=".35"
        stop-color="#fff1b8"
      /><stop offset=".7" stop-color="#da8d33" /><stop
        offset="1"
        stop-color="#ffdc79"
      />
    </linearGradient><linearGradient id="scene-veil" x2="0" y2="1">
      <stop stop-color="#4f1534" /><stop offset=".6" stop-color="#4f153400" />
    </linearGradient><pattern
      id="arch-floral"
      width="48"
      height="48"
      patternUnits="userSpaceOnUse"
    >
      <g stroke="#e6b96b" stroke-width=".65" fill="none" opacity=".1">
        <path
          d="M24 8c-15 8-15 24 0 32 15-8 15-24 0-32ZM8 24c8-15 24-15 32 0-8 15-24 15-32 0Z"
        /><path d="M24 17v14m-7-7h14" />
      </g>
    </pattern><clipPath id="welcome-arch-clip"><path d={arch} /></clipPath>
  </defs><g clip-path="url(#welcome-arch-clip)">
    <path d={arch} fill="url(#welcome-wine)" /><path
      d={arch}
      fill="url(#arch-floral)"
    /><image
      href="/images/dhaba.webp"
      x="-12"
      y="414"
      width="404"
      height="146"
      preserveAspectRatio="xMidYMid slice"
      opacity=".7"
    /><path d="M0 405h380v80H0Z" fill="url(#scene-veil)" /><g
      stroke="#e9ac55"
      stroke-width="1"
      fill="none"
      opacity=".85"
    >
      <path
        d="M42 362v39m-7 0h14v20H35zM33 401l9-7 9 7m-17 22h16M336 375v28m-9 0h18v23h-18zM325 403l11-8 11 8m-20 21h18"
      /><path
        d="M35 432c4 5 10 5 14 0m-12-24h10m-7 1v10m-3 0h6"
        stroke="#ffd980"
      />
    </g>
    <g stroke="#e7b36b" stroke-width="1.2" fill="none" opacity=".95">
      <path
        d="M62 453h83v10H62zM67 464v13m72-13v13M66 455l17 7m-5-7 17 7m-5-7 17 7m-5-7 17 7m-5-7 17 7m-5-7 17 7"
      />
      <path
        d="M258 439h43l-5 8c16 19 12 31-17 31s-34-12-17-31l-4-8Z"
        fill="#7e3041"
      /><ellipse cx="279.5" cy="439" rx="21.5" ry="4" fill="#a85e43" /><path
        d="M266 451c8 5 19 5 27 0m-27 5c8 5 19 5 27 0M270 435c-10-11 11-12 3-23m12 21c-9-10 11-11 3-23"
      /><path d="m268 482 11 8 11-8m-17 1 6-8 6 8" stroke="#ffbf53" />
    </g>
  </g><path
    class="arch-glow"
    d={arch}
    stroke="#efae43"
    stroke-width="7"
    fill="none"
    opacity=".12"
  /><path
    class="arch-reveal"
    d={arch}
    pathLength="1"
    stroke="url(#arch-gold)"
    stroke-width="2"
    fill="none"
  /><path
    d={arch}
    transform="translate(7 8) scale(.963 .968)"
    stroke="#bd7e3e"
    stroke-width=".6"
    fill="none"
    opacity=".7"
  />
</svg>
