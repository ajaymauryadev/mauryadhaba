import {mount} from 'svelte';
const path=location.pathname;
const target=document.getElementById('app')!;
if(path==='/display'){
  import('./DigitalDisplay.svelte').then(({default:App})=>{import('./digital-menu.css');mount(App,{target});});
}else if(path==='/order'||path.startsWith('/order/')||path==='/track'||path.startsWith('/track/')){
  Promise.all([import('./App.svelte'),import('../../../packages/design-system/styles.css'),import('./customer.css')]).then(([{default:App}])=>mount(App,{target}));
}else{
  import('./DigitalMenu.svelte').then(({default:App})=>{import('./digital-menu.css');mount(App,{target});});
}
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));
