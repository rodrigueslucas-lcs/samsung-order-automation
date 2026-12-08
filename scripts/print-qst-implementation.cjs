const {buildCurrentQstReport}=require('../utils/qstImplementationInventory.cjs');
const report=buildCurrentQstReport();
if(process.argv.includes('--json'))console.log(JSON.stringify(report,null,2));
else{
 console.log('Current QST/P1: 143 unique official SAMs; P2=218 and unassigned SAM-25030 are separate. Source presence is not implementation or runtime proof.');
 for(const g of report.groups){console.log(`${g.market} ${g.store}: official=${g.official} active=${g.active} IMPLEMENTED=${g.static.IMPLEMENTED} PARTIAL=${g.static.PARTIAL} NOT_IMPLEMENTED=${g.static.NOT_IMPLEMENTED} EXCLUDED_LOCAL=${g.static.EXCLUDED_LOCAL}`);for(const row of g.cases.filter(r=>r.implementationStatus!=='IMPLEMENTED'))console.log(`- ${row.id}: ${row.implementationStatus} | ${row.clauseGaps.join('; ')}`);}
}
