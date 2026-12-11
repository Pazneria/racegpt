const params=new URLSearchParams(location.search);
const legacy=['classic','track','autoplay','driver','qa','arcadeStart','showcase','inputOverlay','return'];
const template=document.querySelector('#classic');

if(legacy.some(key=>params.has(key))){
 document.title='RaceGPT Classic';
 document.body.replaceChildren(template.content);
 import('../start.ts')
}else{
 template.remove();
 import('./game.js').catch(error=>{
   console.error(error);
   const link=document.createElement('a');
   link.href='?classic=1';link.textContent='Open RaceGPT Classic';
   document.body.replaceChildren('The game could not load. Refresh to retry or ',link)
 })
}
