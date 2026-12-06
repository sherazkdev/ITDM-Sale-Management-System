import {execFileSync} from "node:child_process";
import {readFileSync,statSync,writeFileSync} from "node:fs";
const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
const tracked=git("ls-files","-z").split("\0").filter(Boolean);
const staged=git("diff","--cached","--name-only").split("\n").filter(Boolean);
const forbidden=tracked.filter(p=>/^\.reference\//.test(p)||/\.(dump|sql\.gz|pem|key)$/.test(p)||/(^|\/)\.env(?:\.(?:local|production|test))?$/.test(p));
const patterns=[/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,/\b(?:ghp|gho)_[A-Za-z0-9]{30,}\b/,/\bAKIA[A-Z0-9]{16}\b/,/\bxox[baprs]-[A-Za-z0-9-]{20,}\b/];
const candidates=[...new Set([...tracked,...git("ls-files","--others","--exclude-standard","-z").split("\0").filter(Boolean)])];
const findings=[];let scanned=0;
for(const file of candidates){if(!/\.(?:ts|tsx|js|mjs|mts|json|md|yml|yaml|ps1|example)$/.test(file))continue;const st=statSync(file);if(st.size>2_000_000)continue;const text=readFileSync(file,"utf8");scanned++;if(patterns.some(p=>p.test(text)))findings.push(file);}
const result={branch:git("branch","--show-current"),head:git("rev-parse","--short","HEAD"),stagedFiles:staged,forbiddenTrackedArtifacts:forbidden,baselineReferencePdfs:tracked.filter(p=>/^requirements\/.*\.pdf$/.test(p)),textFilesScanned:scanned,credentialPatternCandidatePaths:findings,limitations:"Pattern scan is not a guarantee of secret-free history; baseline PDFs require confidentiality review. No content or credentials printed."};
writeFileSync(".reference/release-file-audit.json",JSON.stringify(result,null,2));console.log(JSON.stringify(result));
