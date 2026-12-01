import {mount} from 'svelte';import App from './App.svelte';import '../../../packages/design-system/styles.css';import './owner.css';
mount(App,{target:document.getElementById('app')!});
requestAnimationFrame(()=>document.getElementById('boot')?.remove());
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register(import.meta.env.BASE_URL+'sw.js').catch(()=>{}));
