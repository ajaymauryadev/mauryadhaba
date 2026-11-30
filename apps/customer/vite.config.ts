import {defineConfig} from 'vite';
import {svelte} from '@sveltejs/vite-plugin-svelte';
const api=process.env.API_TARGET||'http://127.0.0.1:3001';
export default defineConfig({root:'apps/customer',cacheDir:'../../node_modules/.vite-customer',plugins:[svelte()],server:{port:5173,strictPort:true,fs:{allow:['../..']},proxy:{'/api':api,'/socket.io':{target:api,ws:true}}},build:{outDir:'../../dist/customer',emptyOutDir:true}});

