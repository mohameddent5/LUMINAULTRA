import { selfTest, failureCount as rulesFailures } from "./dsdRules";
import { renderSelfTest, failureCount as renderFailures } from "./dsdRender";
import { eyesSelfTest, failureCount as eyesFailures } from "./dsdEyes";
selfTest();
renderSelfTest();
eyesSelfTest();
const failed = rulesFailures() + renderFailures() + eyesFailures();
if (failed > 0) throw new Error(`${failed} self-test assertion(s) failed`);
console.log("all self-tests passed");
