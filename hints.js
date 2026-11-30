/* Pistas deductivas: no reciben ni consultan la solución del sudoku. */
import { getCandidateMask, maskToDigits, findConflicts } from './engine.js';
const ALL = 0x3fe;
const indices = Array.from({length:81}, (_,i)=>i);
const row = i=>Math.floor(i/9), col = i=>i%9, box = i=>Math.floor(row(i)/3)*3+Math.floor(col(i)/3);
const coord = i=>`F${row(i)+1}C${col(i)+1}`;
const digits = maskToDigits;
const bit = n=>1<<n;
const units = ['fila','columna','bloque'].flatMap((type,t)=>Array.from({length:9},(_,n)=>({type,n,cells:indices.filter(i=>[row,col,box][t](i)===n)})));
const name = u=>`${u.type} ${u.n+1}`;
const peer = (a,b)=>a!==b&&(row(a)===row(b)||col(a)===col(b)||box(a)===box(b));
const list = xs=>xs.map(coord).join(', ');
function* choose(xs,n,start=0,prefix=[]){if(!n){yield prefix;return;}for(let i=start;i<=xs.length-n;i++)yield* choose(xs,n-1,i+1,[...prefix,xs[i]]);}
function eliminate(masks, technique, title, explanation, sources, targets, mask){
  const removals=targets.map(i=>({index:i,mask:masks[i]&mask})).filter(x=>x.mask);
  return removals.length?{kind:'eliminate',technique,title,explanation,sources,removals}:null;
}
function single(board,masks,preferred){
  const order=indices.includes(preferred)?[preferred,...indices.filter(i=>i!==preferred)]:indices;
  for(const i of order){const ds=digits(masks[i]);if(ds.length!==1)continue;
    const raw=digits(getCandidateMask(board,i));
    const exclusion=raw.length===1?`Los otros ocho números ya aparecen en su fila, columna o bloque.`:`Las deducciones anteriores descartan los demás candidatos (${raw.filter(n=>n!==ds[0]).join(', ')}).`;
    return {kind:'place',technique:'naked-single',title:'Único candidato (naked single)',explanation:`En ${coord(i)} solo queda el ${ds[0]}. ${exclusion} Por lo tanto, ${coord(i)} debe ser ${ds[0]}.`,index:i,value:ds[0],sources:raw.length===1?indices.filter(j=>peer(i,j)&&board[j]):[]};
  }
  for(const u of units)for(let d=1;d<=9;d++){const cells=u.cells.filter(i=>masks[i]&bit(d));if(cells.length!==1)continue;const i=cells[0];
    return {kind:'place',technique:'hidden-single',title:'Único lugar (hidden single)',explanation:`En ${u.type==='bloque'?'el':'la'} ${name(u)}, el ${d} solo puede estar en ${coord(i)}: las demás casillas están ocupadas o no admiten ese candidato. Aunque ${coord(i)} tenga otras opciones, el ${d} tiene que ir ahí.`,index:i,value:d,sources:u.cells.filter(j=>j!==i)};
  }return null;
}
function locked(masks){
  for(const u of units)for(let d=1;d<=9;d++){
    const cells=u.cells.filter(i=>masks[i]&bit(d));if(cells.length<2)continue;
    const other=units.filter(v=>v.type!==u.type&&(u.type==='bloque'||v.type==='bloque')&&cells.every(i=>v.cells.includes(i)));
    for(const v of other){const pointing=u.type==='bloque';const step=eliminate(masks,pointing?'pointing':'claiming',pointing?'Candidatos confinados (pointing)':'Interacción línea-bloque (claiming)',`En ${name(u)}, el ${d} está restringido a ${list(cells)}, todas en ${name(v)}. Una de ellas debe contenerlo, así que el ${d} se elimina de las demás casillas de ${name(v)} que no pertenecen a ${name(u)}.`,cells,v.cells.filter(i=>!u.cells.includes(i)),bit(d));if(step)return step;}
  }return null;
}
const subsetNames={2:'Par',3:'Trío',4:'Cuarteto'};
function subsets(masks,n,hidden){
  for(const u of units){const open=u.cells.filter(i=>masks[i]);if(open.length<=n)continue;
    if(!hidden){for(const cells of choose(open.filter(i=>digits(masks[i]).length<=n),n)){const mask=cells.reduce((acc,i)=>acc|masks[i],0);if(digits(mask).length!==n)continue;const step=eliminate(masks,`naked-${n}`,`${subsetNames[n]} desnudo`, `En ${name(u)}, ${list(cells)} solo admiten entre ellas los números ${digits(mask).join(', ')}. Esos ${n} números necesariamente ocupan esas ${n} casillas; pueden descartarse de las demás casillas de la unidad.`,cells,open.filter(i=>!cells.includes(i)),mask);if(step)return step;}}
    else {const available=digits(open.reduce((acc,i)=>acc|masks[i],0));for(const ds of choose(available,n)){const mask=ds.reduce((acc,d)=>acc|bit(d),0);const cells=open.filter(i=>masks[i]&mask);if(cells.length!==n)continue;const step=eliminate(masks,`hidden-${n}`,`${subsetNames[n]} oculto`, `En ${name(u)}, los números ${ds.join(', ')} solo pueden ubicarse en ${list(cells)}. Como son ${n} números para ${n} casillas, eliminamos los demás candidatos de esas casillas.`,cells,cells,ALL&~mask);if(step)return step;}}
  }return null;
}
function fish(masks,n){
  for(const transpose of [false,true]){const major=transpose?col:row,minor=transpose?row:col;const a=transpose?'columnas':'filas',b=transpose?'filas':'columnas';
    for(let d=1;d<=9;d++){const groups=Array.from({length:9},(_,k)=>indices.filter(i=>major(i)===k&&masks[i]&bit(d)));const eligible=groups.map((g,k)=>({g,k})).filter(({g})=>g.length>=2&&g.length<=n);
      for(const combo of choose(eligible,n)){const sources=combo.flatMap(x=>x.g);const covers=[...new Set(sources.map(minor))].sort((x,y)=>x-y);if(covers.length!==n)continue;const bases=combo.map(x=>x.k);const step=eliminate(masks,n===2?'x-wing':'swordfish',n===2?'X-Wing':'Swordfish',`El ${d} de las ${a} ${bases.map(x=>x+1).join(', ')} solo puede ubicarse en las ${b} ${covers.map(x=>x+1).join(', ')}. Cada una de esas ${b} recibirá uno de esos ${d}; se descarta ese candidato en las otras ${a} de esas ${b}.`,sources,indices.filter(i=>covers.includes(minor(i))&&!bases.includes(major(i))),bit(d));if(step)return step;}
    }
  }return null;
}
function xyWing(masks){const pairs=indices.filter(i=>digits(masks[i]).length===2);for(const pivot of pairs){const [x,y]=digits(masks[pivot]);for(const a of pairs.filter(i=>peer(i,pivot)&&(masks[i]&bit(x))&&!(masks[i]&bit(y)))){const z=digits(masks[a]&~bit(x))[0];for(const b of pairs.filter(i=>peer(i,pivot)&&masks[i]===(bit(y)|bit(z)))){const step=eliminate(masks,'xy-wing','XY-Wing',`La casilla pivote ${coord(pivot)} admite ${x} o ${y}. Si contiene ${x}, ${coord(a)} debe contener ${z}; si contiene ${y}, ${coord(b)} debe contener ${z}. En ambos casos, una de las dos alas contiene ${z}. Por eso las casillas que ven a ambas alas no pueden contener ${z}.`,[pivot,a,b],indices.filter(i=>i!==pivot&&peer(i,a)&&peer(i,b)),bit(z));if(step)return step;}}}return null;}

/** Devuelve una secuencia de deducciones hasta la primera colocación o hasta agotar las técnicas. */
export function explainHint(board, preferred=-1){
  if(!Array.isArray(board)||board.length!==81||!board.every(n=>Number.isInteger(n)&&n>=0&&n<=9)||findConflicts(board).size)return [];
  const masks=board.map((n,i)=>n?0:getCandidateMask(board,i));const steps=[];
  // Cada eliminación reduce al menos un bit. No hay ciclos ni búsqueda por ensayo.
  for(let k=0;k<730;k++){
    if(indices.some(i=>!board[i]&&!masks[i]))break;
    const step=single(board,masks,preferred)||locked(masks)||subsets(masks,2,false)||subsets(masks,2,true)||subsets(masks,3,false)||subsets(masks,3,true)||fish(masks,2)||xyWing(masks)||subsets(masks,4,false)||subsets(masks,4,true)||fish(masks,3);
    if(!step)break;
    steps.push({...step,masks:masks.slice()});
    if(step.kind==='place')break;
    for(const {index,mask} of step.removals)masks[index]&=~mask;
  }
  return steps;
}
