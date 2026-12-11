import {rivieraURL} from './routes.js';

const canonical=rivieraURL(location.href);
if(canonical!==location.href)history.replaceState(history.state,'',canonical);

import('./game.js').catch(error=>{
  console.error(error);
  const retry=document.createElement('a');
  retry.href=location.href;
  retry.textContent='Reload Riviera';
  retry.style.color='inherit';
  document.body.replaceChildren('RaceGPT could not load. ',retry);
});
