import {defineConfig} from 'vite';
import {svelte} from '@sveltejs/vite-plugin-svelte';
const api=process.env.API_TARGET||'http://127.0.0.1:3001';
export default defineConfig({root:'apps/owner',base:process.env.VITE_DEPLOY_CLOUDFLARE?'/admin/':'/',cacheDir:'../../node_modules/.vite-owner',plugins:[svelte()],server:{port:5174,strictPort:true,fs:{allow:['../..']},proxy:{'/api':api,'/socket.io':{target:api,ws:true}}},build:{outDir:'../../dist/owner',emptyOutDir:true}});

