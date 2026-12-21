export const premiumExportModes=['slowed-reverb','nightcore'];
// Preview is unrestricted. Decisions use fresh server-returned account access.
export function exportRequirement(format,style,access){
 const paid=['plus','studio'].includes(access?.plan);
 if(format==='wav')return access?.wavRemaining>0?null:paid?'quota':'wav';
 return premiumExportModes.includes(style)&&!paid?'mode':null;
}
