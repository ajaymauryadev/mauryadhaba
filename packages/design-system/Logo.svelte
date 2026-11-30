<script lang="ts">
  import BowlMark from "./BowlMark.svelte";
  export let compact = false;
</script>

<div class:compact class="brand">
  <BowlMark />
  <div>
    <span class="brand-title">Maurya Dhaba</span><span class="brand-tagline">
      <i></i> घर जैसा स्वाद <i></i>
    </span>
  </div>
</div>
