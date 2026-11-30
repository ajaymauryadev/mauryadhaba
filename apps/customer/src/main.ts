import {mount} from 'svelte';import App from './App.svelte';import '../../../packages/design-system/styles.css';
mount(App,{target:document.getElementById('app')!});
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));

import './customer.css';
