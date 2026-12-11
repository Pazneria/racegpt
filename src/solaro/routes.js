// Retire old launch options without dropping invite fragments or unrelated parameters.
const retired=['classic','track','autoplay','driver','qa','arcadeStart','arcadeSession',
  'arcadeParentOrigin','showcase','inputOverlay','return'];
export function rivieraURL(href){
  const url=new URL(href);
  for(const key of retired)if(url.searchParams.has(key))url.searchParams.delete(key);
  return url.href;
}
