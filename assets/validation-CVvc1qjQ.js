import{b as ce,u as fe,r as F,j as e,B as P,A as ye,T as be,S as _e,D as ae}from"./index-EOjypoE2.js";import{U as ve}from"./upload-AMQSxRDX.js";import"https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm";const we=[["circle",{cx:"12",cy:"12",r:"10",key:"1mglay"}],["path",{d:"m9 12 2 2 4-4",key:"dzmm74"}]],je=ce("circle-check",we);const Ne=[["path",{d:"M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z",key:"1rqfz7"}],["path",{d:"M14 2v4a2 2 0 0 0 2 2h4",key:"tnqrlb"}],["path",{d:"M10 12a1 1 0 0 0-1 1v1a1 1 0 0 1-1 1 1 1 0 0 1 1 1v1a1 1 0 0 0 1 1",key:"1oajmo"}],["path",{d:"M14 18a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1 1 1 0 0 1-1-1v-1a1 1 0 0 0-1-1",key:"mpwhp6"}]],Ie=ce("file-json",Ne),G=[14,13,12,11,21,22,23,24],ke=["incisal_mid","zenith","mesial_corner","distal_corner"];function de(n){return n<32?ke[n%4]:n<39?"papilla":"dental_midline"}function Le(n){return n<32?`${de(n)}_${G[Math.floor(n/4)]}`:n<39?`papilla_${G[n-32]}|${G[n-31]}`:"dental_midline"}function ie(n){return n<32?G[Math.floor(n/4)]:null}function q(n,t){const a=n.length;if(!a)return null;const i=(a-1)*(t/100),s=Math.floor(i),o=Math.ceil(i);return s===o?n[s]:n[s]+(n[o]-n[s])*(i-s)}function Te(n,t){return n.length?q([...n].sort((a,i)=>a-i),t):null}function V(n){const t=n.length;if(!t)return{n:0,mean:null,median:null,p90:null,p95:null,max:null};const a=[...n].sort((s,o)=>s-o),i=n.reduce((s,o)=>s+o,0);return{n:t,mean:i/t,median:q(a,50),p90:q(a,90),p95:q(a,95),max:a[t-1]}}const $e=Math.sqrt(-2*Math.log(.05));function Se(n){const t=[];for(let i=0;i<8;i+=1){const s=n.landmarks[String(i*4+2)],o=n.landmarks[String(i*4+3)];s&&o&&s.visible&&o.visible&&t.push(Math.abs(s.x-o.x))}const a=Te(t,50);return a===null?24:a}function me(n,t,a=2){const i=new Map;for(const r of t.images??[])i.set(r.id,r);const s=[];for(const r of n.images??[]){const j=i.get(r.id)??{id:r.id,landmarks:{}},w=Se(r);for(const[$,k]of Object.entries(r.landmarks??{})){const Y=Number.parseInt($,10),N=j.landmarks?j.landmarks[$]:void 0,B={c:Y,visible:!!k.visible,decoded:N!=null,accepted:N?!!N.accepted:!1,w0:w,mmpp:r.mm_per_px??null,err:null,gate_p:null,sigma:null,reasons:[]};N&&(B.err=Math.hypot(N.x-k.x,N.y-k.y),B.gate_p=N.gate_p??null,B.sigma=N.sigma_px??null,B.reasons=N.reasons??[]),s.push(B)}}const o=s.filter(r=>r.decoded),x=o.filter(r=>r.visible),p=o.filter(r=>r.accepted),l=p.filter(r=>r.visible),h=r=>r.visible&&r.err!==null&&r.err<=a,v=s.filter(r=>r.visible).length,u={tau_px:a,n_annotated:s.length,n_visible:v,n_decoded:o.length,n_accepted:p.length,all_predictions:V(x.map(r=>r.err)),accepted_only:V(l.map(r=>r.err)),accepted_normalised_by_crown_width:V(l.map(r=>r.err/r.w0)),accepted_mm:null,acceptance:{precision:0,recall_of_visible:0,false_accept_rate_of_accepted:0,hidden_accept_rate:0,false_reject_rate_of_correct:0,baseline_precision_without_gate:0},sigma_calibration:null,per_landmark_accepted:{},per_tooth_accepted:{},refusal_reasons:{}},g=l.filter(r=>r.mmpp).map(r=>r.err*r.mmpp);g.length&&(u.accepted_mm=V(g));const y=p.filter(h).length,c=o.filter(r=>!r.visible),d=o.filter(h);u.acceptance={precision:y/Math.max(1,p.length),recall_of_visible:y/Math.max(1,v),false_accept_rate_of_accepted:1-y/Math.max(1,p.length),hidden_accept_rate:c.filter(r=>r.accepted).length/Math.max(1,c.length),false_reject_rate_of_correct:d.filter(r=>!r.accepted).length/Math.max(1,d.length),baseline_precision_without_gate:d.length/Math.max(1,o.length)};const b=o.filter(r=>r.gate_p!==null).map(r=>[r.gate_p,h(r)]);if(b.length){const r=b.map(k=>k[0]),j=b.map(k=>k[1]?1:0);let w=0;const $=[];for(let k=0;k<10;k+=1){const Y=k/10,N=(k+1)/10,B=N===1?1e-9:0,S=[];for(let O=0;O<r.length;O+=1)r[O]>=Y&&r[O]<N+B&&S.push(O);if(S.length){const O=S.reduce((K,H)=>K+r[H],0)/S.length,te=S.reduce((K,H)=>K+j[H],0)/S.length;w+=S.length/r.length*Math.abs(O-te),$.push({bin:`${Y.toFixed(1)}-${N.toFixed(1)}`,n:S.length,mean_p:O,empirical:te})}}u.gate_probability_calibration={ece:w,bins:$}}const L=l.filter(r=>r.sigma!==null&&r.sigma!==0).map(r=>[r.err,r.sigma]);if(L.length){const r=L.filter(([j,w])=>j<=$e*w).length;u.sigma_calibration={n:L.length,coverage_at_95:r/L.length,target:.95}}const A=new Map;for(const r of l){const j=r.c>=32?Le(r.c):`${de(r.c)}_${ie(r.c)}`,w=A.get(j)??[];w.push(r.err),A.set(j,w)}u.per_landmark_accepted={};for(const r of Array.from(A.keys()).sort())u.per_landmark_accepted[r]=V(A.get(r));const R=new Map;for(const r of l){const j=ie(r.c);if(j===null)continue;const w=String(j),$=R.get(w)??[];$.push(r.err),R.set(w,$)}u.per_tooth_accepted={};for(const r of Array.from(R.keys()).sort())u.per_tooth_accepted[r]=V(R.get(r));for(const r of o){if(r.accepted)continue;const j=r.reasons.length?r.reasons:["DECODED_BUT_NO_REASON_RECORDED"];for(const w of j)u.refusal_reasons[w]=(u.refusal_reasons[w]??0)+1}return u}const _=(n,t=3)=>n===null?"-":n.toFixed(t);function se(n,t="Landmark benchmark"){const a=n.accepted_only,i=n.all_predictions,s=n.acceptance,o=[`# ${t}`,"",`tau = ${Number.isInteger(n.tau_px)?n.tau_px.toFixed(1):n.tau_px} px; annotated ${n.n_annotated}, visible ${n.n_visible}, decoded ${n.n_decoded}, accepted ${n.n_accepted}.`,"","| | n | mean | median | p90 | p95 | max |","|---|---|---|---|---|---|---|",`| all visible predictions (px) | ${i.n} | ${_(i.mean)} | ${_(i.median)} | ${_(i.p90)} | ${_(i.p95)} | ${_(i.max)} |`,`| accepted visible only (px) | ${a.n} | ${_(a.mean)} | ${_(a.median)} | ${_(a.p90)} | ${_(a.p95)} | ${_(a.max)} |`,"",`Acceptance precision ${_(s.precision)} (without a gate: ${_(s.baseline_precision_without_gate)}); recall of visible ${_(s.recall_of_visible)}; hidden-accept rate ${_(s.hidden_accept_rate)}; false-reject rate of correct ${_(s.false_reject_rate_of_correct)}.`];return n.gate_probability_calibration&&o.push(`Gate-probability ECE ${_(n.gate_probability_calibration.ece)}.`),n.sigma_calibration&&o.push(`Nominal sigma: ${_(n.sigma_calibration.coverage_at_95)} of accepted errors fall inside the claimed 95% circle (target 0.95).`),o.push("",`Refusal reasons: ${JSON.stringify(n.refusal_reasons)}`),`${o.join(`
`)}
`}const Oe="These figures come from a synthetic self-test fixture (fixed seed) that exercises every code path of the evaluator. They are NOT model accuracy and must not be reported as such. Real numbers require the ONNX weights, the paired shards and clinician annotations, none of which are included in this build.",C={dental_midline_shift:{min:0,max:8,unit:"mm",rationale:"a dentate upper midline discrepancy beyond 8 mm is not a measurement error but a cleft/agenesis case outside this tool's scope"},midline_cant:{min:0,max:15,unit:"deg",rationale:"beyond 15 degrees the inter-incisal axis is dominated by head tilt or a facial asymmetry, not dental cant"},occlusal_plane_cant:{min:0,max:15,unit:"deg",rationale:"occlusal plane relative to the interpupillary line cannot exceed 15 degrees without a gross facial asymmetry"},commissural_cant:{min:0,max:15,unit:"deg",rationale:"commissural line versus interpupillary line beyond 15 degrees indicates head roll in the capture"},gingival_display:{min:-8,max:12,unit:"mm",rationale:"negative when the lip covers the zenith at rest; above 12 mm exceeds a full crown plus sulcus"},incisor_display_rest:{min:0,max:14,unit:"mm",rationale:"maxillary incisor display at rest is 0-14 mm across the adult range including full-crown display"},smile_arc:{min:-2,max:2,unit:"category",rationale:"the fitted arc ratio is signed: negative follows the lower lip (consonant), positive is a reverse arc, and beyond +/-2 the fit is not a smile line at all"},buccal_corridor:{min:0,max:60,unit:"%",rationale:"corridor cannot exceed 60 % of smile width while any anterior teeth are visible"},visible_teeth:{min:0,max:8,unit:"count",rationale:"eight maxillary anterior teeth are tracked; more than eight is a duplicate-keypoint artefact"},central_wl_ratio:{min:50,max:110,unit:"%",rationale:"a maxillary central crown wider than tall (above 110 %) or narrower than half its height (below 50 %) is not a central incisor"},central_width_diff:{min:0,max:6,unit:"mm",rationale:"left-right central width difference above 6 mm indicates one crown was mis-segmented"},central_edge_height_diff:{min:0,max:6,unit:"mm",rationale:"incisal edge height difference above 6 mm is a fracture or a mis-placed keypoint"},gingival_margin_diff:{min:0,max:6,unit:"mm",rationale:"left-right gingival margin difference above 6 mm exceeds any gingival asymmetry"},lateral_vs_central:{min:0,max:6,unit:"mm",rationale:"lateral-to-central edge or margin offset above 6 mm indicates a missed lateral keypoint"},lateral_angulation:{min:0,max:35,unit:"deg",rationale:"lateral incisor long axis beyond 35 degrees from vertical is a keypoint artefact"},diastema:{min:0,max:12,unit:"mm",rationale:"a midline diastema above 12 mm would exceed the width of a central incisor"},lateral_central_width_ratio:{min:30,max:100,unit:"%",rationale:"lateral width as a share of central width sits near 60-70 %; 30-100 % covers the adult range"},canine_lateral_width_ratio:{min:40,max:120,unit:"%",rationale:"canine width as a share of lateral width sits near 80 %; beyond 40-120 % a keypoint is wrong"},golden_percentage:{min:20,max:70,unit:"%",rationale:"the central incisor's share of the central+lateral+canine width cannot fall outside 20-70 %"},central_crown_length_error:{min:-12,max:12,unit:"mm",rationale:"signed crown-length error against a patient reference; past ±12 mm the landmarks have locked onto a different tooth rather than mis-measured this one, so the value is a registration failure and not a measurement"}};function M(n,t){if(!Number.isFinite(t))return{ok:!1,reason:"measurement was not a finite number"};const a=C[n];if(!a)return{ok:!0};if(t<a.min||t>a.max){const i=a.unit==="category"||a.unit==="count"?"":` ${a.unit}`;return{ok:!1,reason:`${J(t)}${i} is outside the physiological range for this metric (${J(a.min)}-${J(a.max)}${i}), so the underlying keypoints were unstable on this frame. Reason: ${a.rationale}.`}}return{ok:!0}}function J(n){const t=Math.round(n*10)/10;return Number.isInteger(t)?String(t):t.toFixed(1)}const W=Object.keys(C),m=(n,t,a=!1)=>({green:n,amber:t,derived:a}),Me=[{id:"dental_midline_shift",label:"Dental midline shift vs facial midline",unit:"mm",idealText:"0 mm",grade:"high",refs:[9,10,1,11,12,16],note:"Laypeople accept up to 3 mm [9]. Ratings stayed near the unaltered image at 1 and 2 mm and fell to 57.5 at 4 mm [10]. Specialists detect smaller shifts than general dentists, who detect smaller than laypeople [11][12].",weight:{lay:-.37,dental:-.49},bands:{patient:m([0,2],[0,3]),clinician:m([0,1.5],[0,2.5],!0)}},{id:"midline_cant",label:"Midline cant",unit:"deg",idealText:"0°",grade:"moderate",refs:[11,16],note:"Midlines with 0-3.5° of cant were among the most appealing; tested up to 6.5° [11]. Cut-offs above 3.5° are the paper's extrapolation.",weight:{lay:-.36,dental:-.48},bands:{patient:m([0,3.5],[0,5],!0),clinician:m([0,2.5],[0,4],!0)}},{id:"occlusal_plane_cant",label:"Occlusal plane cant vs interpupillary line",unit:"deg",idealText:"0°",grade:"moderate",refs:[14,1,15,7,16],note:"Scores dropped at 4° and 6° (tested 0, 2, 4, 6) [14]. Lay threshold range 0-4° [1]. Each 1 mm of cant lowered the rating by 3.6% [15].",weight:{lay:-.36,dental:-.49},bands:{patient:m([0,2],[0,4]),clinician:m([0,2],[0,4])}},{id:"commissural_cant",label:"Commissural line vs interpupillary line",unit:"deg",idealText:"0°",grade:"low-moderate",refs:[34,17,18,16],note:"Celebrity best smiles averaged 0.97° vs 1.25° in dental students [34]. With a 3° canted commissure line, 59-61% of laypeople preferred an occlusal plane that follows it [17]. Small effect size [16].",weight:{lay:-.15,dental:-.17},bands:{patient:m([0,1],[0,3],!0),clinician:m([0,1],[0,3],!0)}},{id:"gingival_display",label:"Gingival display at full smile",unit:"mm",idealText:"0 to -2 mm",grade:"high",refs:[2,3,4,5,6,7],note:"Pooled lay acceptance +3 to -2.7 mm, median 0 mm (34 studies) [2]. Dynamic video study: acceptable to 3 mm in female and 1.5 mm in male smiles, steep drop after, rated very low above 6 mm [3]. 'Ugly' threshold 3 mm for dentists and 4 mm for non-professionals [4].",weight:{lay:-.42,dental:-.51},bands:{patient:m([-2,2],[-2,3]),clinician:m([-2,2],[-2,3])},sexBands:{male:m([-2,1.5],[-2,3]),female:m([-2,2],[-2,3])}},{id:"incisor_display_rest",label:"Incisor display at rest",unit:"mm",idealText:"2-4 mm (young adult)",grade:"low",refs:[8],note:"A review states 2-4 mm of maxillary incisor edge at rest as reasonable [8]. Age and lip-length dependent; no threshold study was retrieved, so there is no amber or red band.",weight:{lay:-.24,dental:-.23},reportOnly:!0,bands:{patient:null,clinician:null}},{id:"smile_arc",label:"Smile arc",unit:"category",idealText:"Consonant",grade:"moderate",refs:[15,5,32,33,30,31,16],note:"A consonant arc raised the mean rating by 12.6% over inconsonant [15]. Inverted arc had the strongest negative effect [32]. Laypeople sometimes rate flat as equal or better [30][31].",weight:{lay:-.09,dental:-.21},reportOnly:!0,bands:{patient:null,clinician:null}},{id:"buccal_corridor",label:"Buccal corridor",unit:"%",idealText:"10-15% of smile width",grade:"low",refs:[14,5,37,1,36],note:"At 15% raters gave the highest scores; 5% and 25% drew the most visual attention [14]. Evidence is conflicting [5][37] and culture dependent [36]. The paper's instruction is to weight this low and raise no red flag.",weight:{lay:0,dental:0},bands:{patient:m([10,15],[5,25]),clinician:m([10,15],[5,25])}},{id:"visible_teeth",label:"Visible teeth in the smile",unit:"count",idealText:"Report only",grade:"low",refs:[34,39],note:"Celebrity best smiles showed 12 teeth in 22.2% of cases vs 6.2% of students [34]. No threshold established.",weight:{lay:0,dental:0},reportOnly:!0,bands:{patient:null,clinician:null}},{id:"central_wl_ratio",label:"Central incisor width/length ratio",unit:"%",idealText:"80-85%",grade:"low-moderate",refs:[19,20,16],note:"Dentists and laypeople rated 85% (centrals) with 80% (laterals and canines) most esthetic [19]. Natural Saudi cast mean is about 89% [20]. The classic 75-80% is a convention, not what these studies found.",weight:{lay:-.26,dental:-.39},bands:{patient:m([75,85],[70,90],!0),clinician:m([75,85],[70,90],!0)}},{id:"central_width_diff",label:"Left-right central incisor width difference",unit:"mm",idealText:"0 mm",grade:"moderate",refs:[10,37,20],note:"A single central incisor 2 mm off scored 45.5 vs 90.4 for the control; 1 mm spread across the arch scored 87.8 [10]. Unilateral change of a central was least attractive in all rater groups [37].",weight:{lay:0,dental:0},bands:{patient:m([0,1],[0,2],!0),clinician:m([0,1],[0,2],!0)}},{id:"central_edge_height_diff",label:"Left-right central incisor edge height difference",unit:"mm",idealText:"0 mm",grade:"moderate",refs:[29,16],note:"A central 0.5 mm shorter was one of only two asymmetries rated esthetic [29]. Incisor edge symmetry: medium effect in laypeople, large in the dental group [16].",weight:{lay:-.46,dental:-.54},bands:{patient:m([0,.5],[0,1],!0),clinician:m([0,.5],[0,1],!0)}},{id:"gingival_margin_diff",label:"Left-right gingival margin difference, centrals",unit:"mm",idealText:"0 mm",grade:"moderate",refs:[28,29,16],note:"Laypeople and preclinical students noticed only 2 mm or more; specialists, dentists and clinical students were stricter at every level [28]. A 2 mm gingival migration of one central was still rated esthetic [29].",weight:{lay:-.11,dental:-.01},bands:{patient:m([0,1],[0,2]),clinician:m([0,1],[0,2])}},{id:"lateral_vs_central",label:"Lateral vs central incisor position",unit:"mm",idealText:"Edge 1 mm shorter; margin 1 mm coronal",grade:"low-moderate",refs:[27,30],note:"All rater groups found a lateral gingival margin 1 mm coronal to the central, and a lateral edge 1 mm shorter, most attractive [27]. Equal margins scored 7.16 and a 1 mm difference 7.04, so the difference is trivial [30].",weight:{lay:0,dental:0},bands:{patient:m([0,1],[0,2],!0),clinician:m([0,1],[0,2],!0)}},{id:"lateral_angulation",label:"Lateral incisor mesial angulation",unit:"deg",idealText:"10-15°",grade:"low",refs:[27],note:"Dentists and laypeople scored 10° and 15° highest; orthodontists scored 20° highest [27]. No amber or red band was established.",weight:{lay:0,dental:0},bands:{patient:m([10,20],[10,20]),clinician:m([10,20],[10,20])}},{id:"diastema",label:"Midline diastema",unit:"mm",idealText:"0 mm",grade:"high",refs:[1,15,16],note:"Lay threshold 0-2 mm [1]. Each 1 mm of diastema lowered the rating by 8.7% [15]. Large effect size in both lay and dental groups [16].",weight:{lay:-.55,dental:-.54},bands:{patient:m([0,0],[0,2]),clinician:m([0,0],[0,2])}},{id:"central_crown_length_error",label:"Central incisor crown length error",unit:"mm",idealText:"0 mm",grade:"low-moderate",refs:[4,20],note:"The 'ugly' threshold for central incisor crown length change was 2.0 mm in both dentists and non-professionals [4]. Casts measure anatomic crown, not clinical crown [20].",weight:{lay:0,dental:0},bands:{patient:m([0,1],[0,2],!0),clinician:m([0,1],[0,2],!0)}},{id:"lateral_central_width_ratio",label:"Lateral / central apparent width",unit:"%",idealText:"63-70% observed",grade:"low",refs:[20,24,25,30],note:"Observed 63.7% in Saudi casts [20], 67-70% in Kenyans [24]. Golden 62% matched only 4.0% of Kenyans on one side [24]. An 80% ratio was rated more attractive than 62% and 70% [30].",weight:{lay:-.09,dental:-.1},bands:{patient:m([62,80],[62,80]),clinician:m([62,80],[62,80])}},{id:"canine_lateral_width_ratio",label:"Canine / lateral apparent width",unit:"%",idealText:"78-84% observed",grade:"low",refs:[20,24,25],note:"Observed 78.4% in Saudi casts [20], 82-84% in Kenyans [24], up to 78.5% in Gujarati students [25].",weight:{lay:-.09,dental:-.1},bands:{patient:m([78,84],[78,84]),clinician:m([78,84],[78,84])}},{id:"golden_percentage",label:"Golden percentage (central / lateral / canine)",unit:"%",idealText:"Report only",grade:"low",refs:[23,24,25,26,22],note:"The classic 25/15/10 was not found in a systematic review of 16 studies [23]. Observed 22/15/12 in Kenyans [24] and 22/16/12 in Gujarati students [25]. Reported for interest only, never as a target.",weight:{lay:0,dental:0},reportOnly:!0,bands:{patient:null,clinician:null}}],pe=new Map(Me.map(n=>[n.id,n])),Ee=[{id:1,title:"Laypeople's perceptions of frontal smile esthetics: a systematic review (66 studies)",pmid:"27871700",doi:"10.1016/j.ajodo.2016.06.022"},{id:2,title:"Threshold of acceptability of excessive gingival display by laypersons: systematic review (34 studies)",pmid:"35587001"},{id:3,title:"Influence of maxillary gingival display on perception of smile aesthetics (dynamic video)",pmid:"41604296",doi:"10.1177/14653125251412487"},{id:4,title:"Perceptions of dentists and non-professionals on dental factors affecting smile aesthetics (Vietnam)",pmid:"32138374",doi:"10.3390/ijerph17051638"},{id:5,title:"Perception of altered smile esthetics including buccal corridor, gingival display and smile arc",pmid:"41846774",doi:"10.4103/jpbs.jpbs_551_25"},{id:6,title:"Perception of smile attractiveness based on upper dental midline shift and gingival display",pmid:"41536395",doi:"10.7759/cureus.99173"},{id:7,title:"Impact of occlusal plane cant along with gingival display on smile attractiveness",pmid:"26856663",doi:"10.1111/ocr.12118"},{id:8,title:"Functional Aesthetic Occlusal Plane (FAOP)",pmid:"27653271",doi:"10.1590/2177-6709.21.4.114-125.sar"},{id:9,title:"Impact of midline deviation on smile attractiveness among laypersons",pmid:"40134997",doi:"10.7759/cureus.79479"},{id:10,title:"Effect of midline deviation and crown width disproportion on perception of smile esthetics",pmid:"40405774",doi:"10.1111/jerd.13492"},{id:11,title:"Attractive levels of dental midline shift, midline cant, mouth corner, nose and chin asymmetry",pmid:"42851635",doi:"10.1002/hsr2.73348"},{id:12,title:"Smile attractiveness perception across dental professionals and laypersons",pmid:"41209948",doi:"10.7759/cureus.94037"},{id:13,title:"Perception of upper midline discrepancy with gingival display (Iran)",pmid:"36967115",doi:"10.4041/kjod22.164"},{id:14,title:"Impact of dentolabial variables on esthetic perception: eye tracking study",pmid:"41776802",doi:"10.4103/njcp.njcp_42_25"},{id:15,title:"Pleasant and unpleasant smile characteristics in laypeople (Iran)",pmid:"37565945",doi:"10.1016/j.ajodo.2023.04.022"},{id:16,title:"Analysis of the effect magnitude of different parameters on smile attractiveness (1,040 raters)",pmid:"34796640",doi:"10.1111/jerd.12834"},{id:17,title:"Layperson preference on orientation of transverse occlusal plane and commissure line",pmid:"27881322",doi:"10.1016/j.prosdent.2016.07.027"},{id:18,title:"Preferences on occlusal plane and dental midline in asymmetrical faces",pmid:"40771656",doi:"10.1155/ijod/4232915"},{id:19,title:"Width/length ratio in maxillary anterior teeth: esthetic preferences",pmid:"28513973",doi:"10.1111/jopr.12642"},{id:20,title:"Maxillary anterior teeth dimension and relative width proportion (Saudi)",pmid:"33897325",doi:"10.1016/j.jtumed.2020.12.009"},{id:21,title:"Upper anterior tooth dimensions in a young-adult Indian population in the UK",pmid:"29171516",doi:"10.1038/sj.bdj.2017.986"},{id:22,title:"Golden ratio in teeth across countries: systematic review and meta-analysis (26 studies)",pmid:"37932181",doi:"10.1016/j.prosdent.2023.09.032"},{id:23,title:"Golden percentage in natural maxillary anterior teeth: systematic review",pmid:"34340826",doi:"10.1016/j.prosdent.2021.06.015"},{id:24,title:"Golden proportion, golden percentage and RED proportion in Kenyans",pmid:"38970240",doi:"10.1002/cre2.923"},{id:25,title:"Prevalence of golden percentage, RED and Tarulatha-Ruchi proportion",pmid:"39926964",doi:"10.4103/jpbs.jpbs_845_24"},{id:26,title:"Dentist preferences on anterior teeth proportion and harmony (Pakistan)",pmid:"38553673",doi:"10.1186/s12903-024-04100-4"},{id:27,title:"Impact of variations in maxillary lateral incisor dimensions on smile esthetics",pmid:"34417035",doi:"10.1016/j.ajodo.2020.06.047"},{id:28,title:"Impact of gingival margin asymmetries on smile esthetic perception",pmid:"35821722",doi:"10.15644/asc56/2/7"},{id:29,title:"Esthetic evaluation of dental and gingival asymmetries",pmid:"25986710",doi:"10.1016/j.ortho.2015.03.005"},{id:30,title:"Perception of altered smile esthetics by orthodontists, dentists and laypeople",pmid:"42038189",doi:"10.31661/gmj.vi.3947"},{id:31,title:"Influence of smile arc on esthetic perception relative to gingival display (Iran)",pmid:"42146272",doi:"10.18502/fid.v22i46.20328"},{id:32,title:"Impact of facial pattern and smile arc on perception of male facial attractiveness",pmid:"42908359",doi:"10.1111/jerd.70264"},{id:33,title:"Evaluation of aesthetics of posed smiles",pmid:"40119218",doi:"10.1007/s10006-025-01364-0"},{id:34,title:"Quantification of facial and smile esthetics",pmid:"28552284",doi:"10.1016/j.prosdent.2017.04.002"},{id:35,title:"Perception of smile attractiveness regarding buccal corridor space as defined by the eyes",pmid:"36628925",doi:"10.1111/jerd.13005"},{id:36,title:"Laypersons' perception of smile esthetics from different backgrounds",pmid:"39188396"},{id:37,title:"Perception of smile attractiveness among orthodontists, restorative dentists and laypersons",pmid:"30820086",doi:"10.4103/JCD.JCD_429_18"},{id:38,title:"Golden and RED proportions using two methods (Tirupati)",pmid:"42695117",doi:"10.7759/cureus.113953"},{id:39,title:"Effect of smile esthetics on quality of life (Han Chinese)",pmid:"36573304",doi:"10.1111/jerd.12999"}];new Map(Ee.map(n=>[n.id,n]));function Ae(n,t){const a={green:0,amber:.5,red:1,"report-only":null,unavailable:null};let i=0,s=0;const o=[],x=[];for(const l of n){const h=pe.get(l.id);if(!h)continue;const v=Math.abs(t==="clinician"?h.weight.dental:h.weight.lay),u=a[l.band];if(v===0||u===null){x.push(l.id);continue}i+=v*u,s+=v,o.push(l.id)}return s===0?{score:null,used:o,excluded:x}:{score:Math.round(Math.max(0,Math.min(100,100*(1-i/s)))),used:o,excluded:x}}const z=5,re=8;function le(n){if(n.length===0)return null;const t=[...n].sort((o,x)=>o-x),a=Math.floor(t.length/2);if(t.length%2===1)return t[a]??null;const i=t[a-1],s=t[a];return i===void 0||s===void 0?null:(i+s)/2}function Re(n){const t=C[n];return t?Math.max(.15,(t.max-t.min)*.02):.5}function ue(n,t,a=3.5){const i=n.map(g=>g.value).filter(g=>Number.isFinite(g));if(n.length===0||i.length===0)return{value:null,metric:null,used:0,rejected:0,spread:null};if(n.length===1){const g=n[0];return{value:g?.value??null,metric:g?.metric??null,used:1,rejected:0,spread:null}}const s=le(i);if(s===null){const g=n[0];return{value:g?.value??null,metric:g?.metric??null,used:1,rejected:0,spread:null}}const o=i.map(g=>Math.abs(g-s)),p=1.4826*(le(o)??0),l=Math.max(a*p,Re(t)),h=n.filter(g=>Number.isFinite(g.value)&&Math.abs(g.value-s)<=l),v=n.length-h.length;if(h.length===0)return{value:null,metric:null,used:0,rejected:n.length,spread:p};let u=h[0];for(const g of h)Math.abs(g.value-s)<Math.abs(u.value-s)&&(u=g);return{value:u.value,metric:u.metric,used:h.length,rejected:v,spread:p}}class ne{constructor(t={}){this.history=new Map,this.frames=0,this.window=Math.max(3,t.window??24),this.minSamples=Math.max(2,t.minSamples??5),this.madK=t.madK??3.5}reset(){this.history=new Map,this.frames=0}get framesSeen(){return this.frames}add(t){this.frames+=1;for(const a of t.metrics){if(a.value===null||!a.available||!Number.isFinite(a.value))continue;const i=this.history.get(a.id)??[];i.push({value:a.value,metric:a}),i.length>this.window&&i.splice(0,i.length-this.window),this.history.set(a.id,i)}}samplesFor(t){return this.history.get(t)??[]}summarise(t){const a=[],i=t.metrics.map(y=>{const c=this.history.get(y.id)??[];if(c.length===0)return a.push({samples:0,rejected:0,spread:null,stable:!1}),y;const d=ue(c,y.id,this.madK),b=d.used>=this.minSamples;return a.push({samples:d.used,rejected:d.rejected,spread:d.spread,stable:b}),!d.metric||d.value===null?{...y,value:null,text:"n/a",band:"unavailable",available:!1,sigma:null,reason:`frames disagreed across ${c.length} captures, so this value is not reportable`}:d.metric}),s=i.filter(y=>y.available&&y.value!==null),o=a.filter((y,c)=>y.stable&&(i[c]?.available??!1)).length,x=s.length-o,p=i.length-s.length,l=[];let h="ok";this.frames<3&&l.push(`Values come from ${this.frames===1?"a single frame":`${this.frames} frames`}, so they are provisional. Hold the smile steady for a moment to settle them.`),s.length<z?(h="insufficient",l.push(`Only ${s.length} of ${i.length} metrics could be measured on this capture. At least ${z} are needed before a composite score means anything, so no score is shown.`)):(s.length<re||this.frames<3)&&(h="limited",s.length<re&&l.push(`${s.length} of ${i.length} metrics were measurable; the score rests on fewer metrics than a full assessment uses.`));const v=a.reduce((y,c)=>y+c.rejected,0);v>0&&l.push(`${v} outlying frame ${v===1?"reading was":"readings were"} discarded as unstable, so a single bad frame cannot move the result.`);const u=Ae(i.map(y=>({id:y.id,band:y.band})),t.profile),g=h==="insufficient"?null:u.score;return{...t,metrics:i,score:g,scoreUsed:u.used,scoreExcluded:u.excluded,measured:s.length,notes:[...t.notes,...l],quality:{frames:this.frames,stableMetrics:o,provisionalMetrics:x,withheldMetrics:p,gate:h,reasons:l,perMetric:a}}}}function Z(n,t){return{id:n,label:n,unit:"count",value:t,text:t===null?"n/a":String(t),band:t===null?"unavailable":"green",sigma:null,available:t!==null,derivedBand:!1,grade:"C",refs:[],idealText:"",note:""}}function E(n){const t=Object.entries(n).map(([a,i])=>Z(a,i));return{metrics:t,score:null,scoreUsed:[],scoreExcluded:[],profile:"clinician",measured:t.filter(a=>a.available).length,total:t.length,calibration:null,notes:[],quality:null}}const Q={central_wl_ratio:82,gingival_display:1.5,dental_midline_shift:.4,occlusal_plane_cant:1.2,buccal_corridor:12,lateral_central_width_ratio:66,canine_lateral_width_ratio:80,gingival_margin_diff:.4,diastema:.2},D=(n,t=1)=>Number(n.toFixed(t));function Be(){const n=[];for(const t of W){const a=C[t];if(!a){n.push(`${t} is listed but has no bound`);continue}if(!Number.isFinite(a.min)||!Number.isFinite(a.max)){n.push(`${t} has a non-finite bound`);continue}a.min<a.max||n.push(`${t} has an inverted range`),a.unit||n.push(`${t} declares no unit`),a.rationale.trim().length<20&&n.push(`${t} has no stated rationale`)}return{id:"bounds-table",title:"Every bound is complete and explainable",status:n.length===0?"pass":"fail",measured:`${W.length} bounded metrics · ${W.length-n.length} declare min < max, a unit and a rationale`,detail:n.length===0?"A rejected reading can always be explained to the reader, because every bound carries its anatomical justification.":n.join("; ")}}function Ce(){const n=[];let t=0,a=0;const i=W.length;for(const o of W){const x=C[o];if(!x)continue;const p=x.max-x.min,l=Math.max(p*.02,.2),h=x.min+p/2;M(o,h).ok||n.push(`${o} refuses its own mid-range value ${D(h,2)}`),M(o,x.min).ok&&M(o,x.max).ok?t+=1:n.push(`${o} refuses a value sitting exactly on its bound`),!M(o,x.min-l).ok&&!M(o,x.max+l).ok?a+=1:n.push(`${o} accepts a value one step outside its range`)}const s=n.length===0&&t===i&&a===i;return{id:"boundary-sweep",title:"Bounds are inclusive at the edge and hard outside it",status:s?"pass":"fail",measured:`${t}/${i} accept min, mid and max · ${a}/${i} refuse one step beyond`,detail:s?"A legitimate edge-of-range reading is never lost to an off-by-one, and a value outside the anatomical range is always refused.":n.slice(0,4).join("; ")}}function Ve(){const n=M("central_wl_ratio",300),a=Object.entries(n).filter(([s,o])=>s!=="ok"&&typeof o=="number");return{id:"no-clamping",title:"A refusal is a verdict, never a corrected number",status:n.ok===!1&&a.length===0?"pass":"fail",measured:a.length===0?"300 % width/length ratio refused; the gate returned a reason and no replacement value":`the gate returned substituted fields: ${a.map(([s])=>s).join(", ")}`,detail:a.length===0?"Clamping would silently invent a borderline measurement. The gate instead withholds the value and states why, so nothing in the report is a guess dressed as a reading.":"The gate emitted a numeric substitute, which means a failed measurement could reach the report looking plausible."}}function We(){const t=Array.from({length:12},(x,p)=>({value:80+p%3-1,metric:Z("central_wl_ratio",80+p%3-1)})),a={value:108,metric:Z("central_wl_ratio",108)},i=ue([...t,a],"central_wl_ratio"),s=i.value===null?null:Math.abs(i.value-80),o=s!==null&&s<=2&&i.rejected>=1;return{id:"spike-resistance",title:"One bad frame cannot move a settled reading",status:o?"pass":"fail",measured:i.value===null?"the estimate came back empty":`one 108 % frame among 13 at 80 % → reported ${D(i.value)} % (Δ ${D(s??0)} points), ${i.rejected} frame discarded`,detail:o?"The spike is a real value that a mis-placed keypoint could produce. Median consensus with robust-sigma rejection keeps it out of the report and records that it was discarded.":"A single frame influenced the reported value, which is the failure that used to make the screening impossible to trust."}}function De(){const n=new ne({window:6,minSamples:3});for(let s=0;s<6;s+=1)n.add(E({central_wl_ratio:80+s%3-1}));n.add(E({central_wl_ratio:108}));for(let s=0;s<6;s+=1)n.add(E({central_wl_ratio:80+s%3-1}));const a=n.summarise(E({central_wl_ratio:80})).metrics[0]?.value??null,i=a!==null&&Math.abs(a-80)<=1.2;return{id:"window-recovery",title:"A transient fault does not stick",status:i?"pass":"fail",measured:a===null?"no value was reported after the fault cleared":`after the 108 % frame leaves a 6-frame window the reading returns to ${D(a)} %`,detail:i?"Rejection is bounded to the window, so a blink or a head roll costs one frame rather than the rest of the capture.":"The reading did not return to baseline once the faulty frame left the window."}}function Fe(){const n=new ne,t={central_wl_ratio:80,gingival_display:2,dental_midline_shift:.4};for(let o=0;o<6;o+=1)n.add(E(t));const a=n.summarise(E(t)),i=a.score===null&&a.quality?.gate==="insufficient",s=Object.keys(t).length;return{id:"score-withheld",title:"No composite score from a thin capture",status:i?"pass":"fail",measured:`${s} measurable metrics, below the ${z} required → ${a.score===null?"score withheld":`score ${D(a.score)} shown`}, gate "${a.quality?.gate??"none"}"`,detail:i?"A harmony score built on three metrics would look authoritative and mean nothing. Below the threshold the report shows the measurements and states that no score is possible yet.":"A score was produced from too few metrics, which would present an unreliable figure as a clinical summary."}}function Ye(){const n=new ne;for(let i=0;i<8;i+=1)n.add(E(Q));const t=n.summarise(E(Q)),a=t.score!==null&&t.quality?.gate==="ok";return{id:"score-present",title:"A complete capture does produce a score",status:a?"pass":"fail",measured:t.score===null?`no score from ${Object.keys(Q).length} metrics over 8 frames`:`score ${D(t.score)} from ${t.scoreUsed.length} metrics over 8 frames, gate "${t.quality?.gate}"`,detail:a?"The gate is not simply conservative: when the capture supports an assessment, the score appears and states how many metrics it used.":"A complete capture failed to produce a score, which means the gate would withhold a defensible result."}}function Pe(){const n=Array.from(pe.keys()),t=n.filter(i=>!C[i]),a=n.length-t.length;return{id:"graded-coverage",title:"Graded metrics are inside the gate",status:t.length===0?"pass":"warn",measured:`${a}/${n.length} graded metrics carry a hard physiological bound`,detail:t.length===0?"Every metric that can influence a grade is gated before it is graded.":`No hard bound is declared for: ${t.join(", ")}. These are reported but sit outside the gate's scope.`}}function Ue(){const n=[["NaN",Number.NaN],["+Infinity",Number.POSITIVE_INFINITY],["-Infinity",Number.NEGATIVE_INFINITY]],t=n.filter(([,s])=>M("central_wl_ratio",s).ok),a=n.filter(([,s])=>{const o=M("central_wl_ratio",s);return!o.ok&&(o.reason??"").trim().length===0}),i=t.length===0&&a.length===0;return{id:"non-finite-input",title:"A non-finite reading is refused, not compared",status:i?"pass":"fail",measured:t.length===0?`${n.length} non-finite inputs (NaN, +Infinity, -Infinity) refused, each with a stated reason`:`accepted as a measurement: ${t.map(([s])=>s).join(", ")}`,detail:i?"NaN is false against every comparison, so a plain range test would let it through and the report would show a grade built on nothing. The gate rejects non-finite values before it looks at the bounds, and says why.":"A non-finite value reached the bound comparison, where it can pass as a valid reading or produce a meaningless grade."}}function T(n,t,a){try{return a()}catch(i){return{id:n,title:t,status:"fail",measured:"the check could not complete",detail:i instanceof Error?i.message:String(i)}}}function Ge(){const n=[T("bounds-table","Every bound is complete and explainable",Be),T("boundary-sweep","Bounds are inclusive at the edge and hard outside it",Ce),T("no-clamping","A refusal is a verdict, never a corrected number",Ve),T("non-finite-input","A non-finite reading is refused, not compared",Ue),T("spike-resistance","One bad frame cannot move a settled reading",We),T("window-recovery","A transient fault does not stick",De),T("score-withheld","No composite score from a thin capture",Fe),T("score-present","A complete capture does produce a score",Ye),T("graded-coverage","Graded metrics are inside the gate",Pe)],t=n.filter(s=>s.status==="pass").length,a=n.filter(s=>s.status==="warn").length,i=n.filter(s=>s.status==="fail").length;return{checks:n,passed:t,warned:a,failed:i,total:n.length,boundedMetrics:W.length,generatedAt:new Date().toISOString(),verdict:i>0?"breach":a>0?"attention":"hold"}}const qe=`{
 "schema": "lumina.benchmark/1",
 "_note": "Synthetic self-test fixture (seed 7). Not model output; not accuracy evidence.",
 "images": [
  {
   "id": "selftest-01",
   "mm_per_px": 0.085,
   "landmarks": {
    "0": {
     "x": 24.02,
     "y": 51.83,
     "visible": true
    },
    "1": {
     "x": 22.79,
     "y": 47.34,
     "visible": true
    },
    "2": {
     "x": 11.72,
     "y": 59.44,
     "visible": true
    },
    "3": {
     "x": 36.32,
     "y": 58.93,
     "visible": true
    },
    "4": {
     "x": 48.37,
     "y": 53.8,
     "visible": true
    },
    "5": {
     "x": 47.26,
     "y": 48.74,
     "visible": true
    },
    "6": {
     "x": 37.29,
     "y": 60.01,
     "visible": true
    },
    "7": {
     "x": 59.44,
     "y": 59.93,
     "visible": true
    },
    "8": {
     "x": 75.13,
     "y": 52.64,
     "visible": true
    },
    "9": {
     "x": 74.0,
     "y": 46.68,
     "visible": true
    },
    "10": {
     "x": 63.88,
     "y": 60.52,
     "visible": true
    },
    "11": {
     "x": 86.37,
     "y": 60.19,
     "visible": true
    },
    "12": {
     "x": 103.08,
     "y": 51.26,
     "visible": true
    },
    "13": {
     "x": 101.78,
     "y": 47.97,
     "visible": true
    },
    "14": {
     "x": 90.12,
     "y": 59.83,
     "visible": true
    },
    "15": {
     "x": 116.03,
     "y": 59.29,
     "visible": true
    },
    "16": {
     "x": 127.05,
     "y": 52.85,
     "visible": true
    },
    "17": {
     "x": 125.89,
     "y": 46.64,
     "visible": true
    },
    "18": {
     "x": 115.43,
     "y": 59.39,
     "visible": true
    },
    "19": {
     "x": 138.66,
     "y": 59.77,
     "visible": true
    },
    "20": {
     "x": 154.32,
     "y": 53.62,
     "visible": true
    },
    "21": {
     "x": 153.11,
     "y": 48.18,
     "visible": true
    },
    "22": {
     "x": 142.22,
     "y": 59.8,
     "visible": true
    },
    "23": {
     "x": 166.41,
     "y": 59.27,
     "visible": true
    },
    "24": {
     "x": 179.92,
     "y": 52.52,
     "visible": true
    },
    "25": {
     "x": 178.75,
     "y": 47.98,
     "visible": false
    },
    "26": {
     "x": 168.29,
     "y": 59.88,
     "visible": true
    },
    "27": {
     "x": 191.55,
     "y": 59.99,
     "visible": true
    },
    "28": {
     "x": 205.96,
     "y": 52.74,
     "visible": true
    },
    "29": {
     "x": 204.81,
     "y": 46.69,
     "visible": false
    },
    "30": {
     "x": 194.47,
     "y": 60.32,
     "visible": true
    },
    "31": {
     "x": 217.45,
     "y": 60.41,
     "visible": true
    },
    "32": {
     "x": 36.82,
     "y": 51.66,
     "visible": true
    },
    "33": {
     "x": 63.17,
     "y": 51.39,
     "visible": true
    },
    "34": {
     "x": 88.39,
     "y": 52.41,
     "visible": true
    },
    "35": {
     "x": 114.01,
     "y": 51.98,
     "visible": true
    },
    "36": {
     "x": 139.85,
     "y": 52.27,
     "visible": true
    },
    "37": {
     "x": 166.87,
     "y": 52.12,
     "visible": true
    },
    "38": {
     "x": 193.03,
     "y": 51.7,
     "visible": true
    },
    "39": {
     "x": 104.0,
     "y": 52.7,
     "visible": true
    }
   }
  },
  {
   "id": "selftest-02",
   "mm_per_px": null,
   "landmarks": {
    "0": {
     "x": 22.82,
     "y": 54.48,
     "visible": true
    },
    "1": {
     "x": 21.69,
     "y": 49.0,
     "visible": true
    },
    "2": {
     "x": 11.56,
     "y": 60.74,
     "visible": true
    },
    "3": {
     "x": 34.07,
     "y": 60.99,
     "visible": true
    },
    "4": {
     "x": 51.08,
     "y": 52.18,
     "visible": true
    },
    "5": {
     "x": 49.85,
     "y": 47.05,
     "visible": true
    },
    "6": {
     "x": 38.8,
     "y": 59.54,
     "visible": true
    },
    "7": {
     "x": 63.37,
     "y": 59.49,
     "visible": true
    },
    "8": {
     "x": 74.69,
     "y": 54.47,
     "visible": true
    },
    "9": {
     "x": 73.57,
     "y": 48.73,
     "visible": true
    },
    "10": {
     "x": 63.51,
     "y": 60.53,
     "visible": true
    },
    "11": {
     "x": 85.87,
     "y": 60.21,
     "visible": true
    },
    "12": {
     "x": 101.61,
     "y": 53.87,
     "visible": true
    },
    "13": {
     "x": 100.43,
     "y": 46.67,
     "visible": true
    },
    "14": {
     "x": 89.85,
     "y": 60.64,
     "visible": true
    },
    "15": {
     "x": 113.37,
     "y": 60.18,
     "visible": true
    },
    "16": {
     "x": 127.06,
     "y": 53.18,
     "visible": true
    },
    "17": {
     "x": 125.88,
     "y": 47.12,
     "visible": true
    },
    "18": {
     "x": 115.3,
     "y": 60.19,
     "visible": true
    },
    "19": {
     "x": 138.81,
     "y": 60.39,
     "visible": true
    },
    "20": {
     "x": 154.8,
     "y": 53.81,
     "visible": true
    },
    "21": {
     "x": 153.52,
     "y": 49.05,
     "visible": true
    },
    "22": {
     "x": 142.0,
     "y": 60.24,
     "visible": true
    },
    "23": {
     "x": 167.6,
     "y": 60.34,
     "visible": true
    },
    "24": {
     "x": 180.1,
     "y": 52.24,
     "visible": true
    },
    "25": {
     "x": 178.96,
     "y": 46.8,
     "visible": true
    },
    "26": {
     "x": 168.71,
     "y": 59.98,
     "visible": true
    },
    "27": {
     "x": 191.49,
     "y": 60.52,
     "visible": true
    },
    "28": {
     "x": 206.32,
     "y": 53.25,
     "visible": true
    },
    "29": {
     "x": 205.15,
     "y": 46.36,
     "visible": true
    },
    "30": {
     "x": 194.61,
     "y": 59.66,
     "visible": true
    },
    "31": {
     "x": 218.04,
     "y": 60.11,
     "visible": true
    },
    "32": {
     "x": 35.94,
     "y": 52.3,
     "visible": true
    },
    "33": {
     "x": 62.78,
     "y": 52.72,
     "visible": true
    },
    "34": {
     "x": 88.98,
     "y": 52.01,
     "visible": true
    },
    "35": {
     "x": 114.08,
     "y": 51.44,
     "visible": true
    },
    "36": {
     "x": 140.54,
     "y": 52.02,
     "visible": true
    },
    "37": {
     "x": 165.9,
     "y": 52.65,
     "visible": true
    },
    "38": {
     "x": 192.51,
     "y": 52.32,
     "visible": true
    }
   }
  },
  {
   "id": "selftest-03",
   "mm_per_px": 0.11,
   "landmarks": {
    "0": {
     "x": 23.22,
     "y": 53.78,
     "visible": true
    },
    "1": {
     "x": 22.09,
     "y": 47.29,
     "visible": true
    },
    "2": {
     "x": 11.94,
     "y": 59.8,
     "visible": true
    },
    "3": {
     "x": 34.49,
     "y": 60.24,
     "visible": true
    },
    "4": {
     "x": 50.75,
     "y": 53.21,
     "visible": true
    },
    "5": {
     "x": 49.53,
     "y": 47.19,
     "visible": true
    },
    "6": {
     "x": 38.64,
     "y": 59.33,
     "visible": true
    },
    "7": {
     "x": 62.85,
     "y": 59.47,
     "visible": true
    },
    "8": {
     "x": 76.78,
     "y": 53.21,
     "visible": true
    },
    "9": {
     "x": 75.53,
     "y": 48.59,
     "visible": true
    },
    "10": {
     "x": 64.33,
     "y": 59.92,
     "visible": true
    },
    "11": {
     "x": 89.23,
     "y": 59.51,
     "visible": true
    },
    "12": {
     "x": 102.19,
     "y": 53.53,
     "visible": true
    },
    "13": {
     "x": 100.97,
     "y": 47.44,
     "visible": true
    },
    "14": {
     "x": 90.01,
     "y": 60.68,
     "visible": true
    },
    "15": {
     "x": 114.37,
     "y": 61.01,
     "visible": true
    },
    "16": {
     "x": 127.71,
     "y": 52.4,
     "visible": true
    },
    "17": {
     "x": 126.48,
     "y": 48.4,
     "visible": true
    },
    "18": {
     "x": 115.36,
     "y": 59.67,
     "visible": true
    },
    "19": {
     "x": 140.06,
     "y": 59.94,
     "visible": true
    },
    "20": {
     "x": 153.19,
     "y": 52.94,
     "visible": true
    },
    "21": {
     "x": 152.03,
     "y": 45.88,
     "visible": true
    },
    "22": {
     "x": 141.63,
     "y": 59.54,
     "visible": true
    },
    "23": {
     "x": 164.75,
     "y": 59.91,
     "visible": true
    },
    "24": {
     "x": 180.36,
     "y": 53.22,
     "visible": true
    },
    "25": {
     "x": 179.19,
     "y": 47.01,
     "visible": true
    },
    "26": {
     "x": 168.61,
     "y": 59.29,
     "visible": true
    },
    "27": {
     "x": 192.12,
     "y": 59.28,
     "visible": true
    },
    "28": {
     "x": 206.84,
     "y": 51.64,
     "visible": true
    },
    "29": {
     "x": 205.62,
     "y": 45.69,
     "visible": true
    },
    "30": {
     "x": 194.65,
     "y": 59.38,
     "visible": true
    },
    "31": {
     "x": 219.04,
     "y": 58.92,
     "visible": true
    },
    "32": {
     "x": 36.08,
     "y": 51.21,
     "visible": false
    },
    "33": {
     "x": 61.92,
     "y": 52.06,
     "visible": true
    },
    "34": {
     "x": 87.82,
     "y": 51.34,
     "visible": true
    },
    "35": {
     "x": 114.5,
     "y": 52.67,
     "visible": true
    },
    "36": {
     "x": 140.39,
     "y": 51.84,
     "visible": true
    },
    "37": {
     "x": 166.69,
     "y": 51.35,
     "visible": true
    },
    "38": {
     "x": 192.61,
     "y": 51.48,
     "visible": true
    },
    "39": {
     "x": 104.0,
     "y": 52.61,
     "visible": true
    }
   }
  },
  {
   "id": "selftest-04",
   "mm_per_px": 0.095,
   "landmarks": {
    "0": {
     "x": 24.27,
     "y": 51.45,
     "visible": true
    },
    "1": {
     "x": 23.05,
     "y": 46.42,
     "visible": true
    },
    "2": {
     "x": 12.11,
     "y": 59.89,
     "visible": true
    },
    "3": {
     "x": 36.43,
     "y": 59.53,
     "visible": true
    },
    "4": {
     "x": 50.29,
     "y": 52.71,
     "visible": true
    },
    "5": {
     "x": 49.08,
     "y": 45.6,
     "visible": true
    },
    "6": {
     "x": 38.25,
     "y": 59.46,
     "visible": false
    },
    "7": {
     "x": 62.33,
     "y": 59.25,
     "visible": true
    },
    "8": {
     "x": 77.51,
     "y": 52.13,
     "visible": true
    },
    "9": {
     "x": 76.24,
     "y": 47.42,
     "visible": true
    },
    "10": {
     "x": 64.79,
     "y": 59.27,
     "visible": true
    },
    "11": {
     "x": 90.24,
     "y": 59.4,
     "visible": true
    },
    "12": {
     "x": 102.65,
     "y": 53.53,
     "visible": true
    },
    "13": {
     "x": 101.41,
     "y": 46.63,
     "visible": true
    },
    "14": {
     "x": 90.28,
     "y": 59.93,
     "visible": true
    },
    "15": {
     "x": 115.02,
     "y": 60.13,
     "visible": true
    },
    "16": {
     "x": 129.0,
     "y": 54.74,
     "visible": true
    },
    "17": {
     "x": 127.78,
     "y": 49.35,
     "visible": true
    },
    "18": {
     "x": 116.77,
     "y": 60.75,
     "visible": true
    },
    "19": {
     "x": 141.23,
     "y": 60.2,
     "visible": true
    },
    "20": {
     "x": 154.44,
     "y": 52.74,
     "visible": true
    },
    "21": {
     "x": 153.26,
     "y": 47.04,
     "visible": true
    },
    "22": {
     "x": 142.71,
     "y": 59.68,
     "visible": true
    },
    "23": {
     "x": 166.17,
     "y": 60.16,
     "visible": true
    },
    "24": {
     "x": 180.07,
     "y": 52.83,
     "visible": true
    },
    "25": {
     "x": 178.85,
     "y": 47.63,
     "visible": true
    },
    "26": {
     "x": 167.9,
     "y": 59.3,
     "visible": true
    },
    "27": {
     "x": 192.24,
     "y": 59.72,
     "visible": true
    },
    "28": {
     "x": 205.85,
     "y": 51.29,
     "visible": true
    },
    "29": {
     "x": 204.65,
     "y": 46.66,
     "visible": true
    },
    "30": {
     "x": 193.86,
     "y": 59.26,
     "visible": true
    },
    "31": {
     "x": 217.85,
     "y": 59.64,
     "visible": true
    },
    "32": {
     "x": 37.0,
     "y": 51.44,
     "visible": true
    },
    "33": {
     "x": 62.59,
     "y": 51.8,
     "visible": true
    },
    "34": {
     "x": 88.64,
     "y": 51.38,
     "visible": true
    },
    "35": {
     "x": 114.89,
     "y": 51.35,
     "visible": true
    },
    "36": {
     "x": 140.03,
     "y": 52.49,
     "visible": true
    },
    "37": {
     "x": 167.13,
     "y": 51.89,
     "visible": true
    },
    "38": {
     "x": 192.38,
     "y": 51.59,
     "visible": true
    },
    "39": {
     "x": 104.0,
     "y": 52.27,
     "visible": false
    }
   }
  }
 ]
}
`,ze=`{
 "schema": "lumina.predictions/1",
 "_note": "Synthetic self-test fixture (seed 7). Not model output; not accuracy evidence.",
 "images": [
  {
   "id": "selftest-01",
   "landmarks": {
    "0": {
     "x": 24.92,
     "y": 51.51,
     "accepted": true,
     "gate_p": 0.6159,
     "detection": 0.627,
     "sigma_px": 1.1,
     "reasons": []
    },
    "2": {
     "x": 11.2,
     "y": 61.78,
     "accepted": false,
     "gate_p": 0.1402,
     "detection": 0.566,
     "sigma_px": 1.4,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "4": {
     "x": 48.43,
     "y": 53.27,
     "accepted": true,
     "gate_p": 0.7917,
     "detection": 0.389,
     "sigma_px": 1.1,
     "reasons": []
    },
    "5": {
     "x": 47.04,
     "y": 48.67,
     "accepted": true,
     "gate_p": 0.7765,
     "detection": 0.91,
     "sigma_px": 0.9,
     "reasons": []
    },
    "6": {
     "x": 37.47,
     "y": 59.86,
     "accepted": true,
     "gate_p": 0.87,
     "detection": 0.961,
     "sigma_px": 1.4,
     "reasons": []
    },
    "7": {
     "x": 59.35,
     "y": 59.88,
     "accepted": true,
     "gate_p": 0.8663,
     "detection": 0.481,
     "sigma_px": 1.4,
     "reasons": []
    },
    "8": {
     "x": 74.81,
     "y": 51.83,
     "accepted": true,
     "gate_p": 0.7839,
     "detection": 0.656,
     "sigma_px": 1.1,
     "reasons": []
    },
    "9": {
     "x": 75.16,
     "y": 45.52,
     "accepted": true,
     "gate_p": 0.6184,
     "detection": 0.851,
     "sigma_px": 0.9,
     "reasons": []
    },
    "10": {
     "x": 66.73,
     "y": 61.81,
     "accepted": false,
     "gate_p": 0.313,
     "detection": 0.444,
     "sigma_px": 1.4,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "11": {
     "x": 86.4,
     "y": 60.21,
     "accepted": true,
     "gate_p": 0.8293,
     "detection": 0.551,
     "sigma_px": 1.4,
     "reasons": []
    },
    "12": {
     "x": 102.83,
     "y": 51.61,
     "accepted": true,
     "gate_p": 0.7374,
     "detection": 0.551,
     "sigma_px": 1.1,
     "reasons": []
    },
    "13": {
     "x": 102.56,
     "y": 48.43,
     "accepted": true,
     "gate_p": 0.6813,
     "detection": 0.371,
     "sigma_px": 0.9,
     "reasons": []
    },
    "14": {
     "x": 90.87,
     "y": 59.6,
     "accepted": true,
     "gate_p": 0.6536,
     "detection": 0.664,
     "sigma_px": 1.4,
     "reasons": []
    },
    "15": {
     "x": 117.02,
     "y": 58.14,
     "accepted": true,
     "gate_p": 0.5827,
     "detection": 0.78,
     "sigma_px": 1.4,
     "reasons": []
    },
    "16": {
     "x": 127.2,
     "y": 52.01,
     "accepted": true,
     "gate_p": 0.8296,
     "detection": 0.527,
     "sigma_px": 1.1,
     "reasons": []
    },
    "17": {
     "x": 126.54,
     "y": 45.21,
     "accepted": true,
     "gate_p": 0.5218,
     "detection": 0.811,
     "sigma_px": 0.9,
     "reasons": []
    },
    "18": {
     "x": 115.35,
     "y": 59.8,
     "accepted": true,
     "gate_p": 0.7897,
     "detection": 0.479,
     "sigma_px": 1.4,
     "reasons": []
    },
    "19": {
     "x": 141.36,
     "y": 58.99,
     "accepted": false,
     "gate_p": 0.3685,
     "detection": 0.552,
     "sigma_px": 1.4,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "20": {
     "x": 154.5,
     "y": 53.49,
     "accepted": true,
     "gate_p": 0.8483,
     "detection": 0.88,
     "sigma_px": 1.1,
     "reasons": []
    },
    "21": {
     "x": 153.2,
     "y": 48.12,
     "accepted": true,
     "gate_p": 0.7868,
     "detection": 0.84,
     "sigma_px": 0.9,
     "reasons": []
    },
    "22": {
     "x": 142.53,
     "y": 58.88,
     "accepted": true,
     "gate_p": 0.8214,
     "detection": 0.97,
     "sigma_px": 1.4,
     "reasons": []
    },
    "23": {
     "x": 167.75,
     "y": 60.64,
     "accepted": false,
     "gate_p": 0.4051,
     "detection": 0.404,
     "sigma_px": null,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "24": {
     "x": 179.3,
     "y": 51.59,
     "accepted": true,
     "gate_p": 0.7911,
     "detection": 0.542,
     "sigma_px": 1.1,
     "reasons": []
    },
    "25": {
     "x": 176.64,
     "y": 47.63,
     "accepted": false,
     "gate_p": 0.4471,
     "detection": 0.944,
     "sigma_px": 0.9,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "26": {
     "x": 168.18,
     "y": 60.27,
     "accepted": true,
     "gate_p": 0.7181,
     "detection": 0.466,
     "sigma_px": 1.4,
     "reasons": []
    },
    "27": {
     "x": 191.19,
     "y": 60.45,
     "accepted": true,
     "gate_p": 0.7693,
     "detection": 0.616,
     "sigma_px": 1.4,
     "reasons": []
    },
    "28": {
     "x": 204.05,
     "y": 52.36,
     "accepted": true,
     "gate_p": 0.5952,
     "detection": 0.661,
     "sigma_px": 1.1,
     "reasons": []
    },
    "29": {
     "x": 204.82,
     "y": 46.72,
     "accepted": true,
     "gate_p": 0.834,
     "detection": 0.627,
     "sigma_px": 0.9,
     "reasons": []
    },
    "30": {
     "x": 194.62,
     "y": 59.63,
     "accepted": true,
     "gate_p": 0.8186,
     "detection": 0.373,
     "sigma_px": 1.4,
     "reasons": []
    },
    "31": {
     "x": 217.11,
     "y": 60.27,
     "accepted": true,
     "gate_p": 0.8928,
     "detection": 0.824,
     "sigma_px": null,
     "reasons": []
    },
    "32": {
     "x": 36.34,
     "y": 50.37,
     "accepted": false,
     "gate_p": 0.493,
     "detection": 0.612,
     "sigma_px": 1.7,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "33": {
     "x": 65.24,
     "y": 50.6,
     "accepted": false,
     "gate_p": 0.3384,
     "detection": 0.479,
     "sigma_px": 1.7,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "34": {
     "x": 87.47,
     "y": 52.76,
     "accepted": true,
     "gate_p": 0.6199,
     "detection": 0.35,
     "sigma_px": 1.7,
     "reasons": []
    },
    "36": {
     "x": 139.71,
     "y": 51.59,
     "accepted": false,
     "gate_p": 0.4842,
     "detection": 0.756,
     "sigma_px": 1.7,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "37": {
     "x": 166.02,
     "y": 52.75,
     "accepted": true,
     "gate_p": 0.6409,
     "detection": 0.636,
     "sigma_px": null,
     "reasons": []
    },
    "38": {
     "x": 192.57,
     "y": 52.43,
     "accepted": true,
     "gate_p": 0.7822,
     "detection": 0.435,
     "sigma_px": 1.7,
     "reasons": []
    },
    "39": {
     "x": 104.9,
     "y": 52.8,
     "accepted": true,
     "gate_p": 0.7027,
     "detection": 0.529,
     "sigma_px": 0.8,
     "reasons": []
    }
   }
  },
  {
   "id": "selftest-02",
   "landmarks": {
    "0": {
     "x": 22.01,
     "y": 54.9,
     "accepted": true,
     "gate_p": 0.6941,
     "detection": 0.56,
     "sigma_px": 1.1,
     "reasons": []
    },
    "1": {
     "x": 21.5,
     "y": 48.68,
     "accepted": true,
     "gate_p": 0.8477,
     "detection": 0.973,
     "sigma_px": 0.9,
     "reasons": []
    },
    "2": {
     "x": 11.53,
     "y": 60.79,
     "accepted": true,
     "gate_p": 0.8348,
     "detection": 0.417,
     "sigma_px": 1.4,
     "reasons": []
    },
    "3": {
     "x": 33.09,
     "y": 60.37,
     "accepted": true,
     "gate_p": 0.7005,
     "detection": 0.499,
     "sigma_px": 1.4,
     "reasons": []
    },
    "6": {
     "x": 38.42,
     "y": 58.12,
     "accepted": true,
     "gate_p": 0.7281,
     "detection": 0.976,
     "sigma_px": 1.4,
     "reasons": []
    },
    "8": {
     "x": 74.11,
     "y": 55.25,
     "accepted": true,
     "gate_p": 0.7592,
     "detection": 0.966,
     "sigma_px": 1.1,
     "reasons": []
    },
    "9": {
     "x": 74.45,
     "y": 48.53,
     "accepted": true,
     "gate_p": 0.8552,
     "detection": 0.824,
     "sigma_px": null,
     "reasons": []
    },
    "10": {
     "x": 64.77,
     "y": 61.26,
     "accepted": true,
     "gate_p": 0.8137,
     "detection": 0.718,
     "sigma_px": 1.4,
     "reasons": []
    },
    "11": {
     "x": 85.52,
     "y": 60.32,
     "accepted": true,
     "gate_p": 0.8152,
     "detection": 0.387,
     "sigma_px": 1.4,
     "reasons": []
    },
    "12": {
     "x": 101.46,
     "y": 54.05,
     "accepted": true,
     "gate_p": 0.6968,
     "detection": 0.456,
     "sigma_px": 1.1,
     "reasons": []
    },
    "13": {
     "x": 99.66,
     "y": 46.02,
     "accepted": true,
     "gate_p": 0.7674,
     "detection": 0.316,
     "sigma_px": 0.9,
     "reasons": []
    },
    "14": {
     "x": 87.1,
     "y": 60.6,
     "accepted": false,
     "gate_p": 0.4624,
     "detection": 0.787,
     "sigma_px": 1.4,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "15": {
     "x": 115.42,
     "y": 60.27,
     "accepted": false,
     "gate_p": 0.406,
     "detection": 0.723,
     "sigma_px": null,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "16": {
     "x": 126.33,
     "y": 55.59,
     "accepted": false,
     "gate_p": 0.2165,
     "detection": 0.678,
     "sigma_px": null,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "17": {
     "x": 124.84,
     "y": 46.08,
     "accepted": false,
     "gate_p": 0.4808,
     "detection": 0.96,
     "sigma_px": 0.9,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "18": {
     "x": 115.76,
     "y": 60.07,
     "accepted": true,
     "gate_p": 0.7118,
     "detection": 0.884,
     "sigma_px": 1.4,
     "reasons": []
    },
    "19": {
     "x": 140.5,
     "y": 59.67,
     "accepted": false,
     "gate_p": 0.3362,
     "detection": 0.802,
     "sigma_px": 1.4,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "20": {
     "x": 154.13,
     "y": 53.69,
     "accepted": true,
     "gate_p": 0.801,
     "detection": 0.878,
     "sigma_px": 1.1,
     "reasons": []
    },
    "22": {
     "x": 142.18,
     "y": 59.91,
     "accepted": true,
     "gate_p": 0.8553,
     "detection": 0.489,
     "sigma_px": 1.4,
     "reasons": []
    },
    "23": {
     "x": 166.74,
     "y": 60.87,
     "accepted": true,
     "gate_p": 0.6628,
     "detection": 0.549,
     "sigma_px": null,
     "reasons": []
    },
    "24": {
     "x": 180.09,
     "y": 52.24,
     "accepted": true,
     "gate_p": 0.7703,
     "detection": 0.873,
     "sigma_px": 1.1,
     "reasons": []
    },
    "25": {
     "x": 179.0,
     "y": 46.58,
     "accepted": true,
     "gate_p": 0.7167,
     "detection": 0.985,
     "sigma_px": null,
     "reasons": []
    },
    "26": {
     "x": 169.68,
     "y": 60.57,
     "accepted": true,
     "gate_p": 0.751,
     "detection": 0.619,
     "sigma_px": 1.4,
     "reasons": []
    },
    "27": {
     "x": 191.82,
     "y": 60.15,
     "accepted": true,
     "gate_p": 0.7416,
     "detection": 0.75,
     "sigma_px": 1.4,
     "reasons": []
    },
    "29": {
     "x": 205.5,
     "y": 45.71,
     "accepted": true,
     "gate_p": 0.5901,
     "detection": 0.862,
     "sigma_px": 0.9,
     "reasons": []
    },
    "30": {
     "x": 194.4,
     "y": 60.05,
     "accepted": true,
     "gate_p": 0.8291,
     "detection": 0.659,
     "sigma_px": 1.4,
     "reasons": []
    },
    "31": {
     "x": 217.71,
     "y": 60.39,
     "accepted": true,
     "gate_p": 0.8106,
     "detection": 0.598,
     "sigma_px": 1.4,
     "reasons": []
    },
    "33": {
     "x": 62.98,
     "y": 52.88,
     "accepted": true,
     "gate_p": 0.8416,
     "detection": 0.335,
     "sigma_px": 1.7,
     "reasons": []
    },
    "34": {
     "x": 89.64,
     "y": 51.4,
     "accepted": true,
     "gate_p": 0.5569,
     "detection": 0.808,
     "sigma_px": 1.7,
     "reasons": []
    },
    "35": {
     "x": 117.34,
     "y": 55.03,
     "accepted": false,
     "gate_p": 0.0311,
     "detection": 0.526,
     "sigma_px": 1.7,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "36": {
     "x": 140.5,
     "y": 51.99,
     "accepted": true,
     "gate_p": 0.8,
     "detection": 0.723,
     "sigma_px": 1.7,
     "reasons": []
    },
    "37": {
     "x": 164.88,
     "y": 49.96,
     "accepted": false,
     "gate_p": 0.1842,
     "detection": 0.979,
     "sigma_px": 1.7,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "38": {
     "x": 192.07,
     "y": 51.38,
     "accepted": true,
     "gate_p": 0.5378,
     "detection": 0.628,
     "sigma_px": 1.7,
     "reasons": []
    }
   }
  },
  {
   "id": "selftest-03",
   "landmarks": {
    "0": {
     "x": 23.92,
     "y": 54.74,
     "accepted": true,
     "gate_p": 0.6778,
     "detection": 0.485,
     "sigma_px": null,
     "reasons": []
    },
    "1": {
     "x": 22.17,
     "y": 48.2,
     "accepted": true,
     "gate_p": 0.7884,
     "detection": 0.722,
     "sigma_px": 0.9,
     "reasons": []
    },
    "2": {
     "x": 12.6,
     "y": 60.2,
     "accepted": true,
     "gate_p": 0.5772,
     "detection": 0.54,
     "sigma_px": 1.4,
     "reasons": []
    },
    "3": {
     "x": 33.41,
     "y": 59.69,
     "accepted": true,
     "gate_p": 0.6583,
     "detection": 0.313,
     "sigma_px": 1.4,
     "reasons": []
    },
    "4": {
     "x": 50.46,
     "y": 53.77,
     "accepted": true,
     "gate_p": 0.7642,
     "detection": 0.361,
     "sigma_px": 1.1,
     "reasons": []
    },
    "6": {
     "x": 36.47,
     "y": 59.37,
     "accepted": false,
     "gate_p": 0.4472,
     "detection": 0.79,
     "sigma_px": 1.4,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "7": {
     "x": 62.19,
     "y": 59.94,
     "accepted": true,
     "gate_p": 0.7373,
     "detection": 0.557,
     "sigma_px": 1.4,
     "reasons": []
    },
    "8": {
     "x": 76.76,
     "y": 53.51,
     "accepted": true,
     "gate_p": 0.7434,
     "detection": 0.335,
     "sigma_px": null,
     "reasons": []
    },
    "9": {
     "x": 77.76,
     "y": 48.76,
     "accepted": false,
     "gate_p": 0.2898,
     "detection": 0.342,
     "sigma_px": 0.9,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "10": {
     "x": 65.92,
     "y": 61.86,
     "accepted": false,
     "gate_p": 0.1827,
     "detection": 0.688,
     "sigma_px": 1.4,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "12": {
     "x": 102.16,
     "y": 53.41,
     "accepted": true,
     "gate_p": 0.7887,
     "detection": 0.827,
     "sigma_px": 1.1,
     "reasons": []
    },
    "13": {
     "x": 101.43,
     "y": 47.01,
     "accepted": true,
     "gate_p": 0.8494,
     "detection": 0.641,
     "sigma_px": 0.9,
     "reasons": []
    },
    "15": {
     "x": 114.71,
     "y": 59.23,
     "accepted": true,
     "gate_p": 0.6446,
     "detection": 0.453,
     "sigma_px": 1.4,
     "reasons": []
    },
    "16": {
     "x": 128.28,
     "y": 53.48,
     "accepted": true,
     "gate_p": 0.6623,
     "detection": 0.633,
     "sigma_px": null,
     "reasons": []
    },
    "17": {
     "x": 126.62,
     "y": 48.29,
     "accepted": true,
     "gate_p": 0.8009,
     "detection": 0.676,
     "sigma_px": 0.9,
     "reasons": []
    },
    "18": {
     "x": 114.99,
     "y": 59.56,
     "accepted": true,
     "gate_p": 0.7593,
     "detection": 0.507,
     "sigma_px": 1.4,
     "reasons": []
    },
    "19": {
     "x": 138.51,
     "y": 60.03,
     "accepted": true,
     "gate_p": 0.6608,
     "detection": 0.739,
     "sigma_px": 1.4,
     "reasons": []
    },
    "20": {
     "x": 153.82,
     "y": 51.66,
     "accepted": true,
     "gate_p": 0.7419,
     "detection": 0.803,
     "sigma_px": 1.1,
     "reasons": []
    },
    "21": {
     "x": 151.57,
     "y": 44.92,
     "accepted": true,
     "gate_p": 0.6886,
     "detection": 0.581,
     "sigma_px": 0.9,
     "reasons": []
    },
    "22": {
     "x": 140.79,
     "y": 60.61,
     "accepted": true,
     "gate_p": 0.5433,
     "detection": 0.624,
     "sigma_px": 1.4,
     "reasons": []
    },
    "24": {
     "x": 182.2,
     "y": 52.67,
     "accepted": true,
     "gate_p": 0.6532,
     "detection": 0.707,
     "sigma_px": null,
     "reasons": []
    },
    "25": {
     "x": 179.21,
     "y": 47.2,
     "accepted": true,
     "gate_p": 0.7725,
     "detection": 0.838,
     "sigma_px": 0.9,
     "reasons": []
    },
    "26": {
     "x": 169.09,
     "y": 59.21,
     "accepted": true,
     "gate_p": 0.7894,
     "detection": 0.557,
     "sigma_px": 1.4,
     "reasons": []
    },
    "27": {
     "x": 192.23,
     "y": 60.47,
     "accepted": true,
     "gate_p": 0.6118,
     "detection": 0.477,
     "sigma_px": 1.4,
     "reasons": []
    },
    "28": {
     "x": 210.71,
     "y": 54.57,
     "accepted": false,
     "gate_p": 0.0895,
     "detection": 0.852,
     "sigma_px": 1.1,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "29": {
     "x": 206.24,
     "y": 45.93,
     "accepted": true,
     "gate_p": 0.613,
     "detection": 0.49,
     "sigma_px": 0.9,
     "reasons": []
    },
    "30": {
     "x": 196.63,
     "y": 58.46,
     "accepted": false,
     "gate_p": 0.3768,
     "detection": 0.905,
     "sigma_px": null,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "31": {
     "x": 218.31,
     "y": 58.37,
     "accepted": true,
     "gate_p": 0.7354,
     "detection": 0.639,
     "sigma_px": 1.4,
     "reasons": []
    },
    "32": {
     "x": 35.26,
     "y": 51.41,
     "accepted": true,
     "gate_p": 0.7395,
     "detection": 0.721,
     "sigma_px": 1.7,
     "reasons": []
    },
    "33": {
     "x": 62.21,
     "y": 52.59,
     "accepted": true,
     "gate_p": 0.821,
     "detection": 0.675,
     "sigma_px": 1.7,
     "reasons": []
    },
    "34": {
     "x": 87.59,
     "y": 51.72,
     "accepted": true,
     "gate_p": 0.7241,
     "detection": 0.608,
     "sigma_px": 1.7,
     "reasons": []
    },
    "35": {
     "x": 112.71,
     "y": 52.19,
     "accepted": false,
     "gate_p": 0.3521,
     "detection": 0.531,
     "sigma_px": 1.7,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "36": {
     "x": 141.9,
     "y": 49.22,
     "accepted": false,
     "gate_p": 0.2821,
     "detection": 0.655,
     "sigma_px": 1.7,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "37": {
     "x": 167.59,
     "y": 51.41,
     "accepted": true,
     "gate_p": 0.8013,
     "detection": 0.935,
     "sigma_px": 1.7,
     "reasons": []
    },
    "38": {
     "x": 192.97,
     "y": 51.47,
     "accepted": true,
     "gate_p": 0.8133,
     "detection": 0.748,
     "sigma_px": 1.7,
     "reasons": []
    },
    "39": {
     "x": 103.76,
     "y": 52.91,
     "accepted": true,
     "gate_p": 0.7757,
     "detection": 0.486,
     "sigma_px": 0.8,
     "reasons": []
    }
   }
  },
  {
   "id": "selftest-04",
   "landmarks": {
    "0": {
     "x": 24.38,
     "y": 51.63,
     "accepted": true,
     "gate_p": 0.8364,
     "detection": 0.748,
     "sigma_px": 1.1,
     "reasons": []
    },
    "1": {
     "x": 23.8,
     "y": 46.44,
     "accepted": true,
     "gate_p": 0.7289,
     "detection": 0.792,
     "sigma_px": 0.9,
     "reasons": []
    },
    "2": {
     "x": 11.18,
     "y": 60.65,
     "accepted": true,
     "gate_p": 0.6854,
     "detection": 0.9,
     "sigma_px": 1.4,
     "reasons": []
    },
    "3": {
     "x": 34.24,
     "y": 57.9,
     "accepted": false,
     "gate_p": 0.2622,
     "detection": 0.343,
     "sigma_px": 1.4,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "4": {
     "x": 49.47,
     "y": 52.5,
     "accepted": true,
     "gate_p": 0.759,
     "detection": 0.638,
     "sigma_px": 1.1,
     "reasons": []
    },
    "5": {
     "x": 50.89,
     "y": 45.63,
     "accepted": false,
     "gate_p": 0.4674,
     "detection": 0.669,
     "sigma_px": 0.9,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "8": {
     "x": 76.46,
     "y": 52.57,
     "accepted": true,
     "gate_p": 0.6337,
     "detection": 0.646,
     "sigma_px": 1.1,
     "reasons": []
    },
    "9": {
     "x": 75.65,
     "y": 46.61,
     "accepted": true,
     "gate_p": 0.5581,
     "detection": 0.928,
     "sigma_px": 0.9,
     "reasons": []
    },
    "10": {
     "x": 63.6,
     "y": 58.53,
     "accepted": false,
     "gate_p": 0.4538,
     "detection": 0.872,
     "sigma_px": 1.4,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "11": {
     "x": 89.98,
     "y": 58.11,
     "accepted": true,
     "gate_p": 0.5735,
     "detection": 0.913,
     "sigma_px": 1.4,
     "reasons": []
    },
    "12": {
     "x": 102.59,
     "y": 53.79,
     "accepted": true,
     "gate_p": 0.5214,
     "detection": 0.762,
     "sigma_px": 1.1,
     "reasons": []
    },
    "13": {
     "x": 101.82,
     "y": 46.85,
     "accepted": true,
     "gate_p": 0.736,
     "detection": 0.434,
     "sigma_px": 0.9,
     "reasons": []
    },
    "15": {
     "x": 114.66,
     "y": 59.12,
     "accepted": true,
     "gate_p": 0.5683,
     "detection": 0.66,
     "sigma_px": 1.4,
     "reasons": []
    },
    "16": {
     "x": 128.49,
     "y": 54.21,
     "accepted": true,
     "gate_p": 0.6915,
     "detection": 0.733,
     "sigma_px": 1.1,
     "reasons": []
    },
    "17": {
     "x": 128.82,
     "y": 49.84,
     "accepted": false,
     "gate_p": 0.4601,
     "detection": 0.592,
     "sigma_px": 0.9,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "19": {
     "x": 140.81,
     "y": 62.21,
     "accepted": false,
     "gate_p": 0.4954,
     "detection": 0.78,
     "sigma_px": 1.4,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "20": {
     "x": 154.42,
     "y": 52.65,
     "accepted": true,
     "gate_p": 0.8865,
     "detection": 0.633,
     "sigma_px": 1.1,
     "reasons": []
    },
    "21": {
     "x": 153.65,
     "y": 45.87,
     "accepted": true,
     "gate_p": 0.6434,
     "detection": 0.58,
     "sigma_px": 0.9,
     "reasons": []
    },
    "22": {
     "x": 145.24,
     "y": 56.06,
     "accepted": false,
     "gate_p": 0.0818,
     "detection": 0.877,
     "sigma_px": 1.4,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "23": {
     "x": 165.99,
     "y": 61.05,
     "accepted": true,
     "gate_p": 0.821,
     "detection": 0.429,
     "sigma_px": 1.4,
     "reasons": []
    },
    "25": {
     "x": 179.35,
     "y": 47.47,
     "accepted": true,
     "gate_p": 0.7289,
     "detection": 0.432,
     "sigma_px": 0.9,
     "reasons": []
    },
    "26": {
     "x": 169.56,
     "y": 64.57,
     "accepted": false,
     "gate_p": 0.0284,
     "detection": 0.885,
     "sigma_px": 1.4,
     "reasons": [
      "LOW_VISIBILITY"
     ]
    },
    "27": {
     "x": 191.87,
     "y": 60.41,
     "accepted": true,
     "gate_p": 0.5255,
     "detection": 0.333,
     "sigma_px": 1.4,
     "reasons": []
    },
    "29": {
     "x": 204.9,
     "y": 47.12,
     "accepted": true,
     "gate_p": 0.6782,
     "detection": 0.409,
     "sigma_px": 0.9,
     "reasons": []
    },
    "30": {
     "x": 193.54,
     "y": 59.24,
     "accepted": true,
     "gate_p": 0.7883,
     "detection": 0.541,
     "sigma_px": 1.4,
     "reasons": []
    },
    "31": {
     "x": 217.74,
     "y": 59.25,
     "accepted": true,
     "gate_p": 0.812,
     "detection": 0.721,
     "sigma_px": 1.4,
     "reasons": []
    },
    "32": {
     "x": 36.28,
     "y": 52.52,
     "accepted": true,
     "gate_p": 0.7802,
     "detection": 0.686,
     "sigma_px": 1.7,
     "reasons": []
    },
    "33": {
     "x": 62.9,
     "y": 52.54,
     "accepted": true,
     "gate_p": 0.73,
     "detection": 0.737,
     "sigma_px": 1.7,
     "reasons": []
    },
    "34": {
     "x": 89.01,
     "y": 51.5,
     "accepted": true,
     "gate_p": 0.6885,
     "detection": 0.336,
     "sigma_px": 1.7,
     "reasons": []
    },
    "35": {
     "x": 114.3,
     "y": 52.05,
     "accepted": true,
     "gate_p": 0.7064,
     "detection": 0.428,
     "sigma_px": null,
     "reasons": []
    },
    "37": {
     "x": 167.79,
     "y": 52.98,
     "accepted": true,
     "gate_p": 0.6585,
     "detection": 0.58,
     "sigma_px": 1.7,
     "reasons": []
    },
    "38": {
     "x": 192.77,
     "y": 51.22,
     "accepted": true,
     "gate_p": 0.5263,
     "detection": 0.701,
     "sigma_px": 1.7,
     "reasons": []
    },
    "39": {
     "x": 105.18,
     "y": 51.97,
     "accepted": true,
     "gate_p": 0.5465,
     "detection": 0.382,
     "sigma_px": 0.8,
     "reasons": []
    }
   }
  }
 ]
}
`,ee=2,oe=n=>n==="pass"?"bg-emerald-500/15 text-emerald-300":n==="warn"?"bg-amber-500/15 text-amber-300":"bg-red-500/15 text-red-300",f=(n,t=3)=>n==null?"–":n.toFixed(t),X=(n,t=1)=>n==null?"–":`${(n*100).toFixed(t)}%`;function xe(n){if(!n||typeof n!="object")return!1;const t=n.images;return!Array.isArray(t)||t.length===0?!1:t.every(a=>{if(!a||typeof a!="object")return!1;const i=a;return typeof i.id=="string"&&!!i.landmarks&&typeof i.landmarks=="object"})}let he=null,ge=null;try{const n=JSON.parse(qe),t=JSON.parse(ze);if(!xe(n))throw new Error("self-test annotation fixture is malformed");he=me(n,t,ee)}catch(n){ge=n instanceof Error?n.message:"failed to evaluate the self-test fixture"}function U({label:n,value:t,hint:a}){return e.jsxs("div",{className:"bg-card/50 rounded-lg border border-white/10 p-4",children:[e.jsx("p",{className:"text-xs uppercase tracking-wide text-muted-foreground",children:n}),e.jsx("p",{className:"text-2xl font-bold text-white mt-1",children:t}),a?e.jsx("p",{className:"text-xs text-muted-foreground mt-1",children:a}):null]})}function I({title:n,subtitle:t,children:a}){return e.jsxs("div",{className:"bg-card/50 min-w-0 max-w-full overflow-hidden rounded-lg border border-white/10 p-4 space-y-3",children:[e.jsxs("div",{children:[e.jsx("h2",{className:"text-lg font-semibold text-white",children:n}),t?e.jsx("p",{className:"text-xs text-muted-foreground mt-1",children:t}):null]}),a]})}function Qe(){const[,n]=fe(),[t,a]=F.useState(null),[i,s]=F.useState(null),o=F.useRef(null),x=F.useRef(null),p=F.useMemo(()=>Ge(),[]),l=t?.result??he,h=t?null:ge,v=c=>async d=>{const b=d.target.files?.[0];if(b){s(null);try{const L=JSON.parse(await b.text());if(!xe(L))throw new Error(`${b.name} is not a valid file: expected { "images": [ { "id", "landmarks" } ] }`);c==="gt"?o.current=L:x.current=L;const A=o.current,R=x.current;if(!A||!R){s("Loaded. Now add the other file to run the comparison.");return}const r=me(A,R,ee);if(r.n_decoded===0)throw new Error("No landmark ids matched between the two files — check the image ids.");a({result:r,label:`${b.name} + comparison`})}catch(L){s(L instanceof Error?L.message:"Could not read that file.")}finally{d.target.value=""}}},u=()=>{if(!l)return;const c=new Blob([se(l,"Landmark benchmark")],{type:"text/markdown"}),d=URL.createObjectURL(c),b=document.createElement("a");b.href=d,b.download="landmark-benchmark.md",b.click(),URL.revokeObjectURL(d)},g=()=>{const c=new Blob([JSON.stringify(p,null,2)],{type:"application/json"}),d=URL.createObjectURL(c),b=document.createElement("a");b.href=d,b.download="integrity-audit.json",b.click(),URL.revokeObjectURL(d)},y=l?Object.entries(l.per_landmark_accepted).sort((c,d)=>(d[1].mean??0)-(c[1].mean??0)):[];return e.jsxs("div",{className:"min-h-screen bg-gradient-to-b from-background to-accent/5",children:[e.jsxs("nav",{className:"flex items-center justify-between px-6 py-4 border-b border-white/10 backdrop-blur-sm",children:[e.jsxs("div",{className:"flex items-center gap-3",children:[e.jsx(P,{variant:"ghost",size:"icon",onClick:()=>n("/"),className:"text-white hover:bg-white/10",children:e.jsx(ye,{className:"w-5 h-5"})}),e.jsxs("div",{children:[e.jsx("h1",{className:"font-heading font-bold text-white",children:"Model Validation"}),e.jsx("p",{className:"text-xs text-muted-foreground",children:"Landmark benchmark engine"})]})]}),e.jsxs("span",{className:"text-xs text-muted-foreground",children:["τ = ",ee.toFixed(1)," px"]})]}),e.jsxs("div",{className:"max-w-6xl mx-auto p-6 space-y-6",children:[e.jsxs("div",{className:"bg-amber-900/30 border border-amber-500/40 rounded-lg p-4",children:[e.jsxs("h2",{className:"text-amber-300 font-semibold flex items-center gap-2",children:[e.jsx(be,{className:"w-4 h-4"}),"Self-test data — not model accuracy"]}),e.jsx("p",{className:"text-xs text-amber-100/80 mt-2 leading-relaxed",children:Oe})]}),h?e.jsxs("div",{className:"bg-red-900/30 border border-red-500/40 rounded-lg p-4 text-sm text-red-200",children:["The self-test fixture could not be evaluated: ",h]}):null,e.jsxs(I,{title:"Gate self-audit — executed in this browser",subtitle:"Every property below was just measured by running the shipped gate during this page load. Nothing here is a stored claim or a figure typed into the page.",children:[e.jsxs("div",{className:"flex flex-wrap items-center gap-3 mb-4",children:[e.jsxs("span",{className:`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium ${oe(p.verdict==="hold"?"pass":p.verdict==="attention"?"warn":"fail")}`,children:[e.jsx(_e,{className:"h-3.5 w-3.5"}),p.passed,"/",p.total," properties hold"]}),e.jsxs("span",{className:"text-xs text-muted-foreground",children:[p.boundedMetrics," bounded metrics exercised · computed"," ",new Date(p.generatedAt).toLocaleTimeString()]}),e.jsxs(P,{variant:"ghost",size:"sm",onClick:g,className:"text-cyan-300 hover:bg-white/10 ml-auto",children:[e.jsx(ae,{className:"h-3.5 w-3.5 mr-1.5"}),"Download audit (.json)"]})]}),e.jsx("div",{className:"overflow-x-auto",children:e.jsxs("table",{className:"w-full text-sm",children:[e.jsx("thead",{children:e.jsxs("tr",{className:"text-xs uppercase text-muted-foreground border-b border-white/10",children:[e.jsx("th",{className:"text-left py-2 pr-3 font-medium",children:"Property"}),e.jsx("th",{className:"text-left py-2 px-2 font-medium",children:"Verdict"}),e.jsx("th",{className:"text-left py-2 px-2 font-medium",children:"What was measured"})]})}),e.jsx("tbody",{children:p.checks.map(c=>e.jsxs("tr",{className:"border-b border-white/5 align-top",children:[e.jsxs("td",{className:"py-2 pr-3",children:[e.jsx("div",{className:"font-medium text-foreground",children:c.title}),e.jsx("div",{className:"text-xs text-muted-foreground",children:c.detail})]}),e.jsx("td",{className:"py-2 px-2 whitespace-nowrap",children:e.jsx("span",{className:`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${oe(c.status)}`,children:c.status})}),e.jsx("td",{className:"py-2 px-2 text-xs text-muted-foreground font-mono",children:c.measured})]},c.id))})]})}),e.jsx("p",{className:"text-xs text-muted-foreground mt-3",children:"Reloading this page re-runs the audit from scratch. A property that stops holding appears here in red — it cannot be averaged away by the rest of the report."})]}),l?e.jsxs(e.Fragment,{children:[e.jsxs("div",{className:"grid md:grid-cols-3 gap-4",children:[e.jsxs(I,{title:"Measurement integrity",subtitle:"The gate that stops an impossible reading from being graded",children:[e.jsx("p",{className:"text-sm text-muted-foreground",children:"Landmarks jitter. One frame with a misplaced keypoint produces geometry that is arithmetically valid and physically impossible: a −40 mm gingival display, a 300 % width/length ratio, an 89° cant. Those values are not clamped, because clamping silently invents a borderline measurement. Instead every metric declares the range a human being can actually occupy, and a reading outside it becomes unavailable with a stated reason and is excluded from the score."}),e.jsx("div",{className:"overflow-x-auto",children:e.jsxs("table",{className:"w-full text-sm",children:[e.jsx("thead",{children:e.jsxs("tr",{className:"text-xs uppercase tracking-wide text-muted-foreground",children:[e.jsx("th",{className:"text-left py-1 pr-3",children:"Metric"}),e.jsx("th",{className:"text-left py-1 pr-3",children:"Possible"}),e.jsx("th",{className:"text-left py-1",children:"Why the bound sits there"})]})}),e.jsx("tbody",{children:Object.entries(C).map(([c,d])=>e.jsxs("tr",{className:"border-t border-white/5 align-top",children:[e.jsx("td",{className:"py-2 pr-3 font-mono text-xs text-white whitespace-nowrap",children:c}),e.jsxs("td",{className:"py-2 pr-3 text-white whitespace-nowrap",children:[d.min," – ",d.max,d.unit==="mm"?" mm":d.unit==="deg"?"°":d.unit==="%"?" %":""]}),e.jsx("td",{className:"py-2 text-xs text-muted-foreground",children:d.rationale})]},c))})]})}),e.jsxs("p",{className:"text-xs text-muted-foreground",children:["On top of the gate, every reported value is a median over a rolling window with outlier rejection, so a single spiking frame cannot move a settled reading. A composite harmony score is withheld entirely below ",z," measurable metrics, and the report states how many frames it saw, how many readings it discarded and which metrics are still provisional."]})]}),e.jsxs(I,{title:"Evaluator",subtitle:"evaluate.py, ported to TypeScript",children:[e.jsx("p",{className:"text-xs text-muted-foreground leading-relaxed",children:"The uploaded Python reference stays authoritative and runnable as a CLI. This page runs a faithful port so the same metrics work in the deployed Node-only app."}),e.jsxs("p",{className:"text-xs text-emerald-300 flex items-center gap-1",children:[e.jsx(je,{className:"w-3 h-3"})," Parity asserted against Python output"]})]}),e.jsx(I,{title:"Fixture",subtitle:"Deterministic self-test set",children:e.jsxs("p",{className:"text-xs text-muted-foreground leading-relaxed",children:["4 synthetic cases, seed 7, ",l.n_annotated," annotated landmarks across 40 channels. Exercises refused channels, hidden-but-accepted landmarks and gross errors."]})}),e.jsxs(I,{title:"Data source",subtitle:t?"Your uploaded files":"Bundled self-test",children:[e.jsx("p",{className:"text-xs text-muted-foreground leading-relaxed",children:t?"Results below are computed from the two files you loaded in this browser session.":"Results below are computed from the bundled self-test fixture."}),e.jsx(P,{variant:"ghost",size:"sm",onClick:()=>{o.current=null,x.current=null,a(null),s(null)},className:"text-cyan-300 hover:bg-white/10 px-0",children:"Reset to self-test"})]})]}),e.jsxs("div",{className:"grid grid-cols-2 md:grid-cols-4 gap-3",children:[e.jsx(U,{label:"Annotated",value:String(l.n_annotated),hint:"landmarks in the annotation file"}),e.jsx(U,{label:"Visible",value:String(l.n_visible),hint:"ground-truth visible"}),e.jsx(U,{label:"Decoded",value:String(l.n_decoded),hint:"produced a prediction"}),e.jsx(U,{label:"Accepted",value:String(l.n_accepted),hint:"passed the gate"})]}),e.jsxs(I,{title:"Localisation error (px)",subtitle:"Accepted-only accuracy must be read next to all-prediction accuracy — a gate only helps if it improves reliability.",children:[e.jsx("div",{className:"overflow-x-auto",children:e.jsxs("table",{className:"w-full text-sm",children:[e.jsx("thead",{children:e.jsxs("tr",{className:"text-xs uppercase text-muted-foreground border-b border-white/10",children:[e.jsx("th",{className:"text-left py-2 pr-3 font-medium",children:"Population"}),e.jsx("th",{className:"text-right py-2 px-2 font-medium",children:"n"}),e.jsx("th",{className:"text-right py-2 px-2 font-medium",children:"mean"}),e.jsx("th",{className:"text-right py-2 px-2 font-medium",children:"median"}),e.jsx("th",{className:"text-right py-2 px-2 font-medium",children:"p90"}),e.jsx("th",{className:"text-right py-2 px-2 font-medium",children:"p95"}),e.jsx("th",{className:"text-right py-2 pl-2 font-medium",children:"max"})]})}),e.jsxs("tbody",{className:"text-white",children:[e.jsxs("tr",{className:"border-b border-white/5",children:[e.jsx("td",{className:"py-2 pr-3 text-muted-foreground",children:"All visible predictions"}),e.jsx("td",{className:"text-right px-2",children:l.all_predictions.n}),e.jsx("td",{className:"text-right px-2",children:f(l.all_predictions.mean)}),e.jsx("td",{className:"text-right px-2",children:f(l.all_predictions.median)}),e.jsx("td",{className:"text-right px-2",children:f(l.all_predictions.p90)}),e.jsx("td",{className:"text-right px-2",children:f(l.all_predictions.p95)}),e.jsx("td",{className:"text-right pl-2",children:f(l.all_predictions.max)})]}),e.jsxs("tr",{children:[e.jsx("td",{className:"py-2 pr-3 text-cyan-300",children:"Accepted visible only"}),e.jsx("td",{className:"text-right px-2",children:l.accepted_only.n}),e.jsx("td",{className:"text-right px-2",children:f(l.accepted_only.mean)}),e.jsx("td",{className:"text-right px-2",children:f(l.accepted_only.median)}),e.jsx("td",{className:"text-right px-2",children:f(l.accepted_only.p90)}),e.jsx("td",{className:"text-right px-2",children:f(l.accepted_only.p95)}),e.jsx("td",{className:"text-right pl-2",children:f(l.accepted_only.max)})]})]})]})}),e.jsxs("p",{className:"text-xs text-muted-foreground",children:["Normalised by crown width: mean ",f(l.accepted_normalised_by_crown_width.mean,4),l.accepted_mm?` · in millimetres (${l.accepted_mm.n} cases with a scale): mean ${f(l.accepted_mm.mean,3)} mm`:" · no scale available for millimetre conversion"]})]}),e.jsxs("div",{className:"grid md:grid-cols-2 gap-4",children:[e.jsx(I,{title:"Does the gate help?",subtitle:"Precision with the gate vs. accepting everything",children:e.jsxs("div",{className:"space-y-2",children:[e.jsxs("div",{className:"flex items-baseline justify-between",children:[e.jsx("span",{className:"text-xs text-muted-foreground",children:"With gate"}),e.jsx("span",{className:"text-2xl font-bold text-white",children:f(l.acceptance.precision)})]}),e.jsxs("div",{className:"flex items-baseline justify-between",children:[e.jsx("span",{className:"text-xs text-muted-foreground",children:"Without gate"}),e.jsx("span",{className:"text-xl font-semibold text-muted-foreground",children:f(l.acceptance.baseline_precision_without_gate)})]}),e.jsxs("p",{className:"text-xs text-emerald-300",children:["+",f((l.acceptance.precision-l.acceptance.baseline_precision_without_gate)*100,1)," points"]})]})}),e.jsx(I,{title:"Trade-off",subtitle:"What the gate costs and protects",children:e.jsxs("dl",{className:"text-xs space-y-2",children:[e.jsxs("div",{className:"flex justify-between",children:[e.jsx("dt",{className:"text-muted-foreground",children:"Recall of visible"}),e.jsx("dd",{className:"text-white",children:f(l.acceptance.recall_of_visible)})]}),e.jsxs("div",{className:"flex justify-between",children:[e.jsx("dt",{className:"text-muted-foreground",children:"Hidden-accept rate"}),e.jsx("dd",{className:"text-white",children:f(l.acceptance.hidden_accept_rate)})]}),e.jsxs("div",{className:"flex justify-between",children:[e.jsx("dt",{className:"text-muted-foreground",children:"False-reject rate of correct"}),e.jsx("dd",{className:"text-white",children:f(l.acceptance.false_reject_rate_of_correct)})]}),e.jsxs("div",{className:"flex justify-between",children:[e.jsx("dt",{className:"text-muted-foreground",children:"False-accept rate of accepted"}),e.jsx("dd",{className:"text-white",children:f(l.acceptance.false_accept_rate_of_accepted)})]})]})})]}),l.gate_probability_calibration?e.jsxs(I,{title:"Gate-probability calibration",subtitle:`ECE ${f(l.gate_probability_calibration.ece)} — lower is better. Bars: empirical correctness per confidence bin.`,children:[e.jsx("div",{className:"space-y-1.5",children:l.gate_probability_calibration.bins.map(c=>e.jsxs("div",{className:"flex items-center gap-3 text-xs",children:[e.jsx("span",{className:"w-20 shrink-0 text-muted-foreground tabular-nums",children:c.bin}),e.jsxs("div",{className:"flex-1 h-3 bg-white/5 rounded overflow-hidden relative",children:[e.jsx("div",{className:"h-full bg-cyan-400/70",style:{width:`${Math.max(0,Math.min(1,c.empirical))*100}%`}}),e.jsx("div",{className:"absolute top-0 h-full w-0.5 bg-amber-300",style:{left:`${Math.max(0,Math.min(1,c.mean_p))*100}%`}})]}),e.jsx("span",{className:"w-10 text-right text-white tabular-nums",children:c.n}),e.jsx("span",{className:"w-14 text-right text-muted-foreground tabular-nums",children:X(c.empirical,0)})]},c.bin))}),e.jsx("p",{className:"text-xs text-muted-foreground",children:"Cyan = empirical correctness · amber tick = mean predicted confidence · n = landmarks in bin."})]}):null,e.jsxs("div",{className:"grid md:grid-cols-2 gap-4",children:[e.jsx(I,{title:"Uncertainty coverage",subtitle:"Do the claimed 95% circles actually contain the truth?",children:l.sigma_calibration?e.jsxs("div",{className:"space-y-2",children:[e.jsxs("div",{className:"flex items-baseline justify-between",children:[e.jsx("span",{className:"text-xs text-muted-foreground",children:"Observed coverage"}),e.jsx("span",{className:"text-2xl font-bold text-white",children:X(l.sigma_calibration.coverage_at_95)})]}),e.jsxs("p",{className:"text-xs text-muted-foreground",children:["Target ",X(l.sigma_calibration.target,0)," over ",l.sigma_calibration.n," accepted landmarks with a nominal sigma."]})]}):e.jsx("p",{className:"text-xs text-muted-foreground",children:"No sigma values in this file."})}),e.jsx(I,{title:"Refusal reasons",subtitle:"Why the decoder or gate withheld a landmark",children:Object.keys(l.refusal_reasons).length?e.jsx("ul",{className:"text-xs space-y-2",children:Object.entries(l.refusal_reasons).sort((c,d)=>d[1]-c[1]).map(([c,d])=>e.jsxs("li",{className:"flex justify-between",children:[e.jsx("span",{className:"text-muted-foreground",children:c}),e.jsx("span",{className:"text-white tabular-nums",children:d})]},c))}):e.jsx("p",{className:"text-xs text-muted-foreground",children:"Nothing was refused."})})]}),e.jsx(I,{title:"Per-landmark accuracy",subtitle:"Accepted localisation error by anatomical landmark, worst first.",children:e.jsx("div",{className:"max-h-80 overflow-auto",children:e.jsxs("table",{className:"w-full text-xs",children:[e.jsx("thead",{className:"sticky top-0 bg-card",children:e.jsxs("tr",{className:"uppercase text-muted-foreground border-b border-white/10",children:[e.jsx("th",{className:"text-left py-2 pr-3 font-medium",children:"Landmark"}),e.jsx("th",{className:"text-right py-2 px-2 font-medium",children:"n"}),e.jsx("th",{className:"text-right py-2 px-2 font-medium",children:"mean"}),e.jsx("th",{className:"text-right py-2 px-2 font-medium",children:"median"}),e.jsx("th",{className:"text-right py-2 pl-2 font-medium",children:"p95"})]})}),e.jsx("tbody",{className:"text-white",children:y.map(([c,d])=>e.jsxs("tr",{className:"border-b border-white/5",children:[e.jsx("td",{className:"py-1.5 pr-3 text-muted-foreground",children:c}),e.jsx("td",{className:"text-right px-2 tabular-nums",children:d.n}),e.jsx("td",{className:"text-right px-2 tabular-nums",children:f(d.mean)}),e.jsx("td",{className:"text-right px-2 tabular-nums",children:f(d.median)}),e.jsx("td",{className:"text-right pl-2 tabular-nums",children:f(d.p95)})]},c))})]})})}),e.jsxs(I,{title:"Evaluate your own annotations",subtitle:"Load a ground-truth file and a prediction file (schemas lumina.benchmark/1 and lumina.predictions/1). Nothing is uploaded — both files are read in this browser tab.",children:[e.jsxs("div",{className:"grid sm:grid-cols-2 gap-3",children:[e.jsxs("label",{className:"flex items-center gap-2 bg-white/5 border border-white/10 rounded-lg px-3 py-2 cursor-pointer hover:bg-white/10 text-xs text-white",children:[e.jsx(Ie,{className:"w-4 h-4 text-cyan-300"}),e.jsx("span",{children:"Annotation file (ground truth)"}),e.jsx("input",{type:"file",accept:"application/json,.json",className:"hidden",onChange:v("gt")})]}),e.jsxs("label",{className:"flex items-center gap-2 bg-white/5 border border-white/10 rounded-lg px-3 py-2 cursor-pointer hover:bg-white/10 text-xs text-white",children:[e.jsx(ve,{className:"w-4 h-4 text-cyan-300"}),e.jsx("span",{children:"Prediction file"}),e.jsx("input",{type:"file",accept:"application/json,.json",className:"hidden",onChange:v("pred")})]})]}),i?e.jsx("p",{className:"text-xs text-amber-300",children:i}):null]}),e.jsxs(I,{title:"Reproducible output",subtitle:"The same markdown report the Python CLI prints.",children:[e.jsx("div",{className:"flex flex-wrap items-center gap-2",children:e.jsxs(P,{variant:"ghost",size:"sm",onClick:u,className:"text-cyan-300 hover:bg-white/10",children:[e.jsx(ae,{className:"w-4 h-4 mr-1"})," Download report (.md)"]})}),e.jsxs("details",{className:"text-xs",children:[e.jsx("summary",{className:"cursor-pointer text-muted-foreground hover:text-white",children:"Show report"}),e.jsx("pre",{className:"mt-2 p-3 bg-black/40 border border-white/10 rounded overflow-x-auto text-[11px] text-muted-foreground whitespace-pre-wrap",children:se(l,"Landmark benchmark")})]})]})]}):null]})]})}export{Qe as default};
