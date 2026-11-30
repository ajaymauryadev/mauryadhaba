import {mount} from 'svelte';import App from './App.svelte';import '../../../packages/design-system/styles.css';import './owner.css';
mount(App,{target:document.getElementById('app')!});
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register(import.meta.env.BASE_URL+'sw.js').catch(()=>{}));
