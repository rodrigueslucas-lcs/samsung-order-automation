const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),vm=require('vm');
const source=fs.readFileSync('scripts/run-mx-qst-safe.cjs','utf8');
const declaration=source.match(/const executionArtifacts = (\[[\s\S]*?\n\]);/);
assert.ok(declaration,'Runner cleanup targets must be inspectable without executing authentication');
for(const custom of [false,true])test(`MX cleanup preserves peer evidence and removes only owned reporter outputs: ${custom?'custom root':'default root'}`,()=>{
 const artifactDir=path.resolve(custom?'test-results/mx-isolated':'test-results');
 const targets=vm.runInNewContext(declaration[1],{path,artifactDir,reportFile:path.join(artifactDir,'mx-qst-safe-results.json'),runtimeSummaryFile:path.join(artifactDir,'runtime-summary.json'),allureResultsDir:path.join(artifactDir,'allure-results'),allureReportDir:path.join(artifactDir,'allure-report')});
 const peer=path.join(artifactDir,'evidence/qst-completion/pe-run/trace.zip'),old=path.join(artifactDir,'evidence/retained-observation.json');
 const owned=['qst-evidence.json','qst-summary.json'].map(n=>path.join(artifactDir,'evidence',n));
 const files=new Set([peer,old,...owned]);
 // Model recursive deletion exactly; no real workspace files are deleted.
 for(const target of targets)for(const file of files)if(file===target||file.startsWith(target+path.sep))files.delete(file);
 assert.ok(files.has(peer),'another market trace must survive a new MX campaign');assert.ok(files.has(old),'historical evidence must survive');
 for(const file of owned)assert.ok(!files.has(file),'current reporter JSON is cleared for the new campaign');
 assert.ok(!targets.includes(path.join(artifactDir,'evidence')));
});
