/** Manual Keep and Hide are mutually exclusive. No explicit decision leaves Keep untouched. */
export function humanOutfitDecisionPatch(patch:{isLocked?:boolean;isRejected?:boolean;rejectionReasons?:string[]}) {
  const next:{isLocked?:boolean;isRejected?:boolean;rejectionReasons?:string[]}={};
  if(patch.isLocked!==undefined){
    next.isLocked=patch.isLocked;
    if(patch.isLocked){next.isRejected=false;next.rejectionReasons=[]}
  }
  if(patch.isRejected!==undefined){
    next.isRejected=patch.isRejected;
    if(patch.isRejected)next.isLocked=false;
    else if(patch.rejectionReasons===undefined)next.rejectionReasons=[];
  }
  return next;
}
