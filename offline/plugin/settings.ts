export interface ExtSettings {
  defaultCategory:'elective'|'required';
  showUpdateResult:boolean;
  updatePageLimit:number;
  updatePageDelay:number;
}
const defaults: ExtSettings={
  defaultCategory:'elective', showUpdateResult:true,
  updatePageLimit:5, updatePageDelay:500
};

export async function loadSettings():Promise<ExtSettings> {
  const data=await chrome.storage.local.get({...defaults});
  return {
    defaultCategory:data.defaultCategory==='required'?'required':'elective',
    showUpdateResult:data.showUpdateResult!==false,
    updatePageLimit:Math.min(20,Math.max(1, Math.floor(Number(data.updatePageLimit)||defaults.updatePageLimit))),
    updatePageDelay:Math.min(5000,Math.max(200, Number(data.updatePageDelay)||defaults.updatePageDelay))
  };
}
