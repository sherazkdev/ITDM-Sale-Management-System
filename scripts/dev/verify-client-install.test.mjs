import test from 'node:test';
import assert from 'node:assert/strict';
import {validateSetup} from '../windows/initialize-client.mjs';
const valid={ITDMS_SETUP_ADMIN_URL:'postgresql://operator@127.0.0.1:55454/postgres',ITDMS_SETUP_DATABASE:'itdms_fresh_test',ITDMS_SETUP_ROLE:'itdms_runtime_test',ITDMS_SETUP_USERNAME:'operator.test',ITDMS_SETUP_PASSWORD:'Synthetic-test-only-12345'};
test('setup rejects cloud, non-maintenance database, weak admin and colliding ports',()=>{
  for(const change of [{ITDMS_SETUP_ADMIN_URL:'postgresql://operator@cloud.invalid/postgres'},{ITDMS_SETUP_ADMIN_URL:'postgresql://operator@127.0.0.1/itdms_live'},{ITDMS_SETUP_PASSWORD:''},{ITDMS_SETUP_WEB_PORT:'3000'},{ITDMS_SETUP_DATABASE:'postgres'}])assert.throws(()=>validateSetup({...valid,...change}));
});
test('setup accepts explicit local fresh target and matching port configuration',()=>{const r=validateSetup(valid);assert.equal(r.database,'itdms_fresh_test');assert.equal(r.apiPort,3000);assert.equal(r.webPort,3011);});
