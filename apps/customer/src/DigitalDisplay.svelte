<script lang="ts">
 import {onMount} from "svelte";
 import {getPriceList,groups,categoryName,portion,price,type PriceData} from "./price-list";
 let data=$state<PriceData|null>(null),error=$state(false),loading=$state(true),page=$state(0);
 const categoryGroups=$derived(groups(data?.items||[]));
 const pages=$derived(Array.from({length:Math.ceil(categoryGroups.length/4)},(_,i)=>categoryGroups.slice(i*4,i*4+4)));
 async function load(){try{data=await getPriceList();error=false;page=Math.min(page,Math.max(0,pages.length-1))}catch{error=true}finally{loading=false}}
 onMount(()=>{load();const refresh=setInterval(load,60000);const rotate=setInterval(()=>{if(pages.length>1)page=(page+1)%pages.length},15000);return()=>{clearInterval(refresh);clearInterval(rotate)}});
</script>
<div class="display-board"><header><div><h1>{data?.settings.digitalMenu.displayName||"Maurya Bhojnalaya"}</h1><p>{data?.settings.digitalMenu.tagline||"घर जैसा स्वाद"} · भोजन मूल्य सूची</p></div><span>यहीं बैठकर खाने की सुविधा</span></header>
{#if error}<p class="display-error">{data ? "कनेक्शन उपलब्ध नहीं है। पिछली मूल्य सूची दिखाई जा रही है।" : "मेन्यू अभी उपलब्ध नहीं है। कनेक्शन आने पर फिर कोशिश होगी।"}</p>{/if}
{#each pages[page]||[] as [name,items]}<section class="display-category"><h2>{categoryName(name,true)}</h2>{#each items as item}<div class="display-item"><strong>{item.hindi}</strong><span>{#each item.variants as variant}{portion(variant.name,true)} {price(variant.price)}　{/each}</span></div>{/each}</section>{/each}
{#if pages.length>1}<footer>{page+1} / {pages.length}</footer>{/if}
</div>
{#if loading&&!data}<div class="digital-loading" role="status" aria-live="polite"><div class="digital-loading-spinner" aria-hidden="true"></div><strong>मेन्यू खुल रहा है…</strong></div>{/if}
