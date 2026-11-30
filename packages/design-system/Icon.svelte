<script lang="ts">
  export let name = "bowl";
  export let size = 22;
  export let stroke = 1.7;
  const paths: Record<string, string> = {
    rice: "M3 13h18c-2 10-16 10-18 0ZM6 10l2-2m3 2 2-2m3 2 2-2M8 5l1-2m5 2 1-2",
    roti: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 8h.01M15 7h.01M12 12h.01M7 14h.01M15 16h.01",
    drink: "M6 6h12l-2 15H8L6 6Zm1 5h10M13 6l2-4h4",
    home: "m3 11 9-8 9 8M5 9v12h5v-7h4v7h5V9",
    search: "m21 21-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
    bag: "M5 7h14l1 14H4L5 7Zm4 0V5a3 3 0 0 1 6 0v2",
    close: "m6 6 12 12M6 18 18 6",
    plus: "M12 5v14M5 12h14",
    minus: "M5 12h14",
    arrow: "M5 12h14m-6-6 6 6-6 6",
    back: "M19 12H5m6-6-6 6 6 6",
    check: "m5 12 4 4L19 6",
    leaf: "M20 3C8 2 2 8 5 16c6 6 15 0 15-13ZM5 20 16 8",
    clock: "M12 7v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0",
    plate: "M3 2v7c0 3 5 3 5 0V2M5.5 2v20M19 22V2c-6 3-5 12 0 12",
    parcel: "m3 7 9-5 9 5v11l-9 5-9-5V7Zm0 0 9 5 9-5M12 12v11M7 4l10 6",
    bell: "M4 17h16l-2-4V9a6 6 0 0 0-12 0v4l-2 4Zm6 3h4",
    settings:
      "M10 2h4l1 3 3 2 3 1-1 4 1 4-3 1-3 2-1 3h-4l-1-3-3-2-3-1 1-4-1-4 3-1 3-2 1-3ZM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
    grid: "M3 3h7v7H3V3Zm11 0h7v7h-7V3ZM3 14h7v7H3v-7Zm11 0h7v7h-7v-7Z",
    history: "M3 4v6h6M3 10a9 9 0 1 1 0 5M12 7v5l4 2",
    edit: "m15 3 6 6-12 12H3v-6L15 3Zm-3 3 6 6",
    trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",
    logout: "M10 3H3v18h7M9 12h13m-5-5 5 5-5 5",
    download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
    sound: "M3 9v6h4l5 5V4L7 9H3Zm13-2a7 7 0 0 1 0 10m3-13a11 11 0 0 1 0 16",
    user: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 22v-3a8 8 0 0 1 16 0v3",
    phone: "M5 2H2c-1 12 8 21 20 20v-3l-6-4-3 3-7-7 3-3-4-6Z",
    sun: "M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8ZM12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2",
    heart: "M12 21 3 12C-3 4 7-2 12 5c5-7 15-1 9 7l-9 9Z",
    wifi: "M2 7a16 16 0 0 1 20 0M5 11a11 11 0 0 1 14 0M9 15a5 5 0 0 1 6 0M12 20h.01",
    chevron: "m8 4 8 8-8 8",
    bowl: "M3 12h18c-1 11-17 11-18 0Zm2 9h14M8 9C3 4 12 5 8 1m5 8c-5-5 4-4 0-8m5 8c-5-5 4-4 0-8",
  };
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={stroke}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d={paths[name] || paths.bowl} />
</svg>
