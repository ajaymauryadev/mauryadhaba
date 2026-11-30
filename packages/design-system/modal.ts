// Move focus into custom dialogs, contain keyboard navigation and restore focus.
export function modal(node:HTMLElement,close:()=>void){
 const previous=document.activeElement as HTMLElement|null;
 const elements=()=>Array.from(node.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),textarea,select,[tabindex="0"]'));
 queueMicrotask(()=>elements()[0]?.focus());
 const handler=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();close();}if(event.key==='Tab'){const list=elements(),first=list[0],last=list.at(-1);if(event.shiftKey&&(document.activeElement===first||document.activeElement===node)){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}};
 node.addEventListener('keydown',handler);
 return {destroy(){node.removeEventListener('keydown',handler);previous?.focus();}};
}
