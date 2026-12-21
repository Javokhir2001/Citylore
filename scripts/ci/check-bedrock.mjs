// Read-only, credential-free planner. No SDK, network, cloud writes or inference.
import {readFile} from 'node:fs/promises';
import {connectionPlan,budgetEstimate} from '../../src/server/chat/bedrock-readiness.ts';
try {
 if(process.argv.length!==3)throw Error('selection required');
 const source=await readFile(process.argv[2],'utf8');
 if(Buffer.byteLength(source)>8192)throw Error('selection too large');
 const {selection,budget}=JSON.parse(source);
 const plan=connectionPlan(selection);
 const estimate=budgetEstimate(selection.model,budget.inputTokensPerTurn,budget.dailyAttempts,budget.maxDailyUsd);
 console.log(JSON.stringify({offlineOnly:true,...plan,budget:estimate},null,2));
}catch{
 console.error('BEDROCK_PLAN_REJECTED: use one local selection JSON; see docs/16-bedrock-connection.md. No AWS calls were made.');
 process.exitCode=1;
}
