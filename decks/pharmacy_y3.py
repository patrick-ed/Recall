#!/usr/bin/env python3
"""UK MPharm Year 3 flashcards.

Run with no arguments to write one importable .txt file per deck (tab-separated).
Run with --inject PATH_TO_collection.json to add the decks straight into Recall
(quit Recall first, otherwise it will overwrite the file on exit).

Content reflects UK practice (BNF / NICE / MHRA) as of 2024–25. Always check the
current BNF and guidelines; local trust guidance may differ.
"""
import json, os, sys, time, uuid

DECKS = {
"Pharmacy Y3 – Cardiovascular": [
("NICE NG136: first-line antihypertensive for a 45-year-old white man without diabetes?",
 "**ACE inhibitor or ARB** (e.g. ramipril / losartan).\nUnder 55 and not of Black African/African-Caribbean origin."),
("NICE NG136: first-line antihypertensive if aged ≥55, or of Black African/African-Caribbean origin (no diabetes)?",
 "**Calcium-channel blocker** (e.g. amlodipine).\nIf a CCB is unsuitable (oedema, heart failure) → thiazide-like diuretic."),
("NICE NG136: first-line antihypertensive for a person with type 2 diabetes, any age or ethnicity?",
 "**ACE inhibitor or ARB.**\n(ARB preferred over ACEi in people of Black African/African-Caribbean origin.)"),
("NICE NG136: step 4 (resistant hypertension) options?",
 "Confirm adherence and BP (ABPM/HBPM), check K⁺.\n• K⁺ **≤4.5 mmol/L** → consider low-dose **spironolactone**\n• K⁺ **over 4.5 mmol/L** → consider **alpha- or beta-blocker**\nSeek specialist advice if still uncontrolled."),
("Clinic BP targets (NICE NG136)?",
 "• Under 80 years: **below 140/90**\n• ≥80 years: **below 150/90**\n(ABPM/HBPM targets are 5 mmHg lower: 135/85 and 145/85.)"),
("Which thiazide-like diuretics does NICE prefer, and why not bendroflumethiazide?",
 "**Indapamide** or **chlortalidone** — better outcome evidence.\nPeople already stable on bendroflumethiazide/HCTZ can continue."),
("Mechanism of ACE-inhibitor cough, and what to do?",
 "Reduced breakdown of **bradykinin** (ACE = kininase II).\nSwitch to an **ARB**, which doesn't affect bradykinin."),
("Monitoring when starting an ACE inhibitor?",
 "**U&Es (creatinine/eGFR + K⁺)** before starting, 1–2 weeks after starting and after each dose increase.\nAccept creatinine rise up to 30% (or eGFR fall up to 25%); higher → stop/investigate."),
("The 'triple whammy' combination?",
 "**ACEi/ARB + diuretic + NSAID** → high risk of **acute kidney injury**.\nAvoid NSAIDs; counsel on OTC ibuprofen."),
("Pillars of HFrEF treatment (NICE NG106 / ESC)?",
 "1. **ACEi** (or ARB; or **sacubitril/valsartan** if EF ≤35% and still symptomatic)\n2. **Beta-blocker** licensed for HF (bisoprolol, carvedilol, nebivolol)\n3. **MRA** (spironolactone/eplerenone)\n4. **SGLT2 inhibitor** (dapagliflozin/empagliflozin)\n+ loop diuretic for congestion (symptoms only)."),
("Switching from an ACE inhibitor to sacubitril/valsartan — key safety point?",
 "Stop the ACEi at least **36 hours** before the first dose — risk of **angioedema** (both inhibit bradykinin breakdown)."),
("AF: which score assesses stroke risk, and when is anticoagulation offered?",
 "**CHA₂DS₂-VASc**. Offer anticoagulation if score **≥2**; consider in men with score 1.\nBleeding risk: **ORBIT** score (NICE NG196) — address modifiable risks, don't withhold solely on score."),
("AF: first-line rate control drugs?",
 "**Beta-blocker** (not sotalol) or **rate-limiting CCB** (diltiazem/verapamil).\n**Digoxin** monotherapy only if sedentary.\nAvoid verapamil/diltiazem in HFrEF."),
("NICE NG238: statin for primary prevention (QRISK3 ≥10%) vs secondary prevention?",
 "• Primary: **atorvastatin 20 mg**\n• Secondary (established CVD): **atorvastatin 80 mg**\nAim for **over 40% reduction in non-HDL cholesterol**."),
("Statin monitoring?",
 "**LFTs** at baseline, 3 months and 12 months.\nBaseline lipids, HbA1c, U&E, TSH.\n**CK** only if muscle symptoms (stop if CK over 5× ULN)."),
("Why limit simvastatin with amiodarone, diltiazem, verapamil or amlodipine?",
 "They **inhibit CYP3A4** → raised simvastatin levels → **myopathy/rhabdomyolysis**.\nMax simvastatin **20 mg** with amiodarone, amlodipine, diltiazem or verapamil.\nClarithromycin: **avoid** (withhold statin during course)."),
("Factors that predispose to digoxin toxicity?",
 "**Hypokalaemia**, hypomagnesaemia, hypercalcaemia, renal impairment, elderly, hypothyroidism.\nInteracting drugs: amiodarone, verapamil, diltiazem, clarithromycin, loop/thiazide diuretics (via low K⁺)."),
("Signs of digoxin toxicity and its antidote?",
 "Nausea/vomiting, diarrhoea, confusion, **visual disturbance (yellow/green — xanthopsia)**, bradycardia, arrhythmias.\nAntidote: **digoxin-specific antibody fragments (DigiFab)**.\nLevels: take **≥6 hours post-dose**."),
("Key adverse effects of amiodarone?",
 "**Thyroid** (hypo- and hyper-), **pulmonary fibrosis**, **hepatotoxicity**, **photosensitivity**, corneal microdeposits, slate-grey skin, peripheral neuropathy.\nVery long half-life (~50 days) → interactions persist after stopping."),
("Amiodarone monitoring?",
 "**TFTs and LFTs** before treatment and **every 6 months**.\nChest X-ray at baseline; ECG/K⁺ before starting."),
("GTN tablets: storage and counselling?",
 "Keep in the **original glass bottle**, discard **8 weeks** after opening (spray lasts longer).\nSit down; 1 dose sublingually, repeat after 5 min; if pain persists **5 minutes after the second dose → call 999**.\nSide effects: headache, flushing, dizziness. **Avoid PDE-5 inhibitors** (sildenafil)."),
],

"Pharmacy Y3 – Respiratory & Endocrine": [
("BTS/NICE/SIGN 2024 asthma guideline: initial treatment for a newly diagnosed adult (≥12 years)?",
 "**As-needed low-dose ICS/formoterol (AIR therapy)** — e.g. budesonide/formoterol.\nSABA-only treatment is **no longer recommended**."),
("Asthma (≥12 years): step after AIR therapy if still uncontrolled?",
 "**Low-dose MART** (ICS/formoterol maintenance + reliever).\nThen **moderate-dose MART**; then check FeNO/eosinophils and refer to specialist."),
("Why does formoterol (and not salmeterol) suit MART regimens?",
 "**Fast onset** of action (1–3 min) as well as long duration, so it can act as a reliever."),
("Counselling point for ICS to reduce oral candidiasis and dysphonia?",
 "**Rinse mouth (and gargle) with water after use**; use a **spacer** with pMDIs."),
("NICE NG115 COPD: next step after SABA/SAMA if there are **no** asthmatic features?",
 "**LABA + LAMA**.\n(If asthmatic/steroid-responsive features → LABA + ICS.)\nStill exacerbating → **triple therapy** (LABA + LAMA + ICS)."),
("Theophylline: target range and why smoking status matters?",
 "**10–20 mg/L** (some benefit from 5–15).\nSmoking **induces CYP1A2** → lower levels. **Stopping smoking** → levels rise → toxicity (arrhythmias, seizures, vomiting).\nPrescribe **by brand** (MR products differ)."),
("Theophylline: drugs that raise levels?",
 "CYP1A2 inhibitors: **ciprofloxacin**, **clarithromycin/erythromycin**, **fluvoxamine**, cimetidine, allopurinol (high dose).\nAlso heart failure, liver disease, viral infections."),
("NICE NG28: first-line drug for type 2 diabetes, and when to add an SGLT2 inhibitor?",
 "**Metformin** (titrate; MR if GI intolerance).\nAdd an **SGLT2i** once metformin is tolerated if: **heart failure**, **established ASCVD**, or **QRISK2 over 10%**.\nAlso consider SGLT2i in CKD."),
("Metformin and renal function?",
 "**Review dose if eGFR under 45**; **stop if eGFR under 30** (lactic acidosis risk).\nWithhold for iodinated contrast/AKI/dehydration."),
("HbA1c targets in type 2 diabetes (NICE)?",
 "• Lifestyle or single drug **not** causing hypos: **48 mmol/mol (6.5%)**\n• On a drug that can cause hypos (e.g. SU, insulin): **53 mmol/mol (7.0%)**\nIndividualise (frailty etc.)."),
("Diabetes 'sick day rules' — which drugs to temporarily stop? (SADMANS)",
 "**S**ulfonylureas, **A**CE inhibitors, **D**iuretics, **M**etformin, **A**RBs, **N**SAIDs, **S**GLT2 inhibitors.\nRestart 24–48 h after eating and drinking normally. **Never stop insulin** — monitor more often."),
("Important adverse effects of SGLT2 inhibitors?",
 "**DKA** (can be **euglycaemic**), **genital mycotic infections**, UTI, volume depletion, **Fournier's gangrene** (rare).\nStop during acute illness/surgery."),
("Treatment of hypoglycaemia in a conscious adult?",
 "**15–20 g fast-acting glucose** (e.g. 4–5 glucose tablets, 150–200 mL fruit juice).\nRecheck after **10–15 min**, repeat up to 3 times; then a long-acting carbohydrate.\nUnconscious: **IM glucagon 1 mg** or IV glucose; never give anything by mouth."),
("Levothyroxine administration counselling?",
 "Take on an **empty stomach, 30–60 min before breakfast** (or caffeine).\nSeparate from **calcium, iron, antacids, PPIs** by **4 hours**.\nMonitor **TSH** 6–8 weeks after any change."),
("Levothyroxine starting dose in elderly or cardiac disease?",
 "**25 mcg (to 50 mcg) daily**, titrate slowly — risk of precipitating angina/arrhythmias.\nOtherwise ~1.6 mcg/kg/day."),
("Carbimazole: key safety counselling?",
 "Risk of **agranulocytosis** — report **sore throat, fever, mouth ulcers, bruising** immediately → FBC and stop if neutropenia.\nAlso: avoid in first trimester (propylthiouracil preferred), acute pancreatitis."),
("When should systemic corticosteroids be withdrawn gradually?",
 "If **over 40 mg prednisolone/day for over 1 week**, **over 3 weeks** at any dose, repeat courses, recent long course, or other risk of HPA suppression.\nIssue a **Steroid Emergency Card** / blue steroid card."),
("Steroid sick day rules for adrenal insufficiency?",
 "**Double the usual glucocorticoid dose** during fever/illness needing bed rest/antibiotics.\nIf vomiting → **IM hydrocortisone 100 mg** and seek urgent help."),
("Alendronic acid (weekly) administration?",
 "Swallow whole with a **full glass of plain water** on an **empty stomach**, **≥30 min** before food/drink/other meds.\n**Stay upright** for 30 min.\nReport heartburn/dysphagia (oesophagitis). Dental check — **osteonecrosis of the jaw**."),
("Signs of corticosteroid excess (Cushing's) from long-term use?",
 "Weight gain, moon face, skin thinning/bruising, hyperglycaemia, hypertension, osteoporosis, proximal myopathy, mood change, infection risk, peptic ulceration (with NSAIDs)."),
],

"Pharmacy Y3 – Pharmacokinetics & Calculations": [
("How many half-lives to reach steady state (or to eliminate a drug)?",
 "About **4–5 half-lives** (~94–97%)."),
("Formula for a loading dose?",
 "**LD = Vd × Cp(target) ÷ F**\n(adjust for salt factor S if needed)."),
("Relationship between clearance, Vd and half-life?",
 "**t½ = 0.693 × Vd ÷ CL**\nCL = k × Vd (k = elimination rate constant)."),
("Cockcroft–Gault equation (SI units)?",
 "**CrCl (mL/min) = (140 − age) × weight (kg) × F ÷ SCr (µmol/L)**\nF = **1.23 male**, **1.04 female**.\nUse for DOACs and narrow-therapeutic-index drugs (BNF)."),
("Which body weight in Cockcroft–Gault?",
 "Generally **actual body weight**; for obese patients (or extremes), consider **ideal/adjusted body weight** per local guidance.\nDOACs: use **actual** body weight (BNF)."),
("Name three drugs with zero-order (saturable) kinetics at therapeutic doses.",
 "**Phenytoin**, **ethanol**, high-dose **aspirin** (salicylate).\nSmall dose increases → disproportionate rises in level."),
("Phenytoin: target range and why low albumin matters?",
 "**10–20 mg/L** (total).\nHighly protein-bound — with **low albumin** (or renal failure) free fraction rises, so a 'normal' total level may be toxic. Correct level or measure free phenytoin."),
("Signs of phenytoin toxicity?",
 "**Nystagmus**, **ataxia**, slurred speech, diplopia, confusion.\nLong-term: gingival hyperplasia, hirsutism, coarse facies, osteomalacia, folate deficiency."),
("Define bioavailability (F).",
 "The **fraction of an administered dose reaching the systemic circulation unchanged**. IV = 1 (100%)."),
("Drugs with high first-pass metabolism?",
 "**GTN** (given sublingually), **propranolol**, **morphine**, lidocaine, verapamil, levodopa."),
("Major enzyme (CYP) inducers?",
 "**Carbamazepine, phenytoin, phenobarbital, rifampicin, St John's wort**, chronic alcohol, **smoking** (CYP1A2), efavirenz, modafinil.\nEffect develops over **~2–3 weeks**."),
("Major enzyme (CYP) inhibitors?",
 "**Clarithromycin/erythromycin**, azole antifungals (**ketoconazole, itraconazole, fluconazole**), **ritonavir**, **grapefruit juice**, **amiodarone**, **ciprofloxacin**, diltiazem/verapamil, cimetidine, fluoxetine/paroxetine (CYP2D6).\nEffect is **rapid** (days)."),
("Gentamicin (once-daily) — what is monitored and why?",
 "**Trough/pre-dose levels** (e.g. **under 1 mg/L**, or per nomogram such as Hartford/Urban–Craig) and **renal function**.\nToxicity: **nephrotoxicity** and **ototoxicity** (vestibular/cochlear, may be irreversible)."),
("Vancomycin: monitoring and infusion reaction?",
 "**Pre-dose (trough) levels**, typically **10–15 mg/L** (15–20 for serious infections — local guidance), plus renal function.\nRapid infusion → **vancomycin infusion reaction ('red man syndrome')** — infuse slowly (≤10 mg/min)."),
("How much drug is in a 1% w/v solution?",
 "**1 g in 100 mL = 10 mg/mL**."),
("Adrenaline 1 in 1000 — what concentration?",
 "**1 mg/mL** (1 g in 1000 mL).\n(1 in 10,000 = 100 micrograms/mL.)\nAnaphylaxis IM adult dose: **500 micrograms = 0.5 mL of 1 in 1000**."),
("IV drip rate formula?",
 "**Drops/min = volume (mL) × drop factor (drops/mL) ÷ time (min)**.\nStandard giving set: 20 drops/mL (blood set: 15)."),
("Worked example: 1 L sodium chloride 0.9% over 8 hours with a 20 drops/mL set?",
 "1000 × 20 ÷ 480 = **≈42 drops/min**.\n(Rate = 125 mL/hour.)"),
("How much sodium chloride is in 500 mL of 0.9% w/v?",
 "0.9 g/100 mL × 5 = **4.5 g**."),
("Converting oral morphine to subcutaneous morphine/diamorphine?",
 "• Oral morphine → **SC morphine**: **divide by 2**\n• Oral morphine → **SC diamorphine**: **divide by 3**\n(Check palliative care guidance; reduce for incomplete cross-tolerance when switching opioid.)"),
("Converting oral morphine to oral oxycodone?",
 "Oral oxycodone is ~**1.5×** as potent as oral morphine (BNF) → **divide morphine dose by 1.5** (many local guides use ÷2 for safety)."),
],

"Pharmacy Y3 – CNS & Mental Health": [
("First-line antidepressant class, and preferred choice after MI?",
 "**SSRI**. After MI / cardiac disease: **sertraline** (best safety evidence)."),
("Serotonin syndrome — triad of features?",
 "1. **Neuromuscular**: clonus, hyperreflexia, tremor\n2. **Autonomic**: hyperthermia, tachycardia, sweating, diarrhoea\n3. **Altered mental state**: agitation, confusion\nCauses: SSRIs + MAOIs, tramadol, triptans, linezolid, St John's wort."),
("Why is a washout needed when switching from fluoxetine to an MAOI?",
 "Very long half-life (active metabolite **norfluoxetine**) → wait **at least 5 weeks** before starting an MAOI."),
("Citalopram/escitalopram: key safety issue and dose limit in the elderly?",
 "Dose-dependent **QT prolongation**.\nCitalopram max **20 mg** daily if over 65 or hepatic impairment (40 mg otherwise). Avoid with other QT-prolonging drugs."),
("SSRIs: two important adverse effects in older people?",
 "**Hyponatraemia** (SIADH) — check Na⁺ if drowsy/confused.\n**GI bleeding** — especially with NSAIDs/anticoagulants; consider **PPI** cover."),
("Lithium: target range and timing of levels?",
 "**0.4–1.0 mmol/L** (lower end for maintenance/elderly).\nSample **12 hours post-dose**.\nWeekly after starting/dose change until stable, then **every 3 months** for the first year, then every 6 months (if stable)."),
("Signs of lithium toxicity?",
 "**Coarse tremor**, diarrhoea, vomiting, **ataxia**, slurred speech, confusion, drowsiness → convulsions, coma.\n(Fine tremor is a common side effect at therapeutic levels.)"),
("Drugs/conditions that increase lithium levels?",
 "**NSAIDs**, **ACE inhibitors/ARBs**, **diuretics** (esp. thiazides), dehydration, low-salt diet, renal impairment.\nPrescribe **by brand**; carry purple lithium pack/record book."),
("Lithium long-term monitoring?",
 "**Renal function (eGFR)** and **thyroid function** every 6 months; also weight, calcium (hyperparathyroidism)."),
("Clozapine: haematological monitoring schedule?",
 "Risk of **agranulocytosis/neutropenia**.\nFBC **weekly for 18 weeks**, then **fortnightly** until 1 year, then **monthly**. Must be registered with a monitoring service."),
("Clozapine: other important risks?",
 "**Constipation → paralytic ileus** (potentially fatal), **myocarditis/cardiomyopathy**, hypersalivation, seizures, weight gain/metabolic syndrome.\n**Stopping smoking raises levels** (CYP1A2) — may need dose reduction."),
("Neuroleptic malignant syndrome — features?",
 "**Hyperthermia**, **muscle rigidity**, **altered consciousness**, **autonomic instability**, **raised CK**.\nStop antipsychotic; medical emergency."),
("Sodium valproate in women/girls who could become pregnant?",
 "**Highly teratogenic** (neural tube defects, neurodevelopmental disorders).\nMust not be used unless the **Pregnancy Prevention Programme** is in place (MHRA 2024: two specialists must agree for new patients under 55).\nDispense in **original full packs** with warning card."),
("Antiepileptics that must be kept on the same manufacturer's product (MHRA category 1)?",
 "**Phenytoin, carbamazepine, phenobarbital, primidone**."),
("Carbamazepine: key cautions?",
 "**HLA-B\\*1502** (Han Chinese, Thai) → Stevens–Johnson syndrome — test before starting.\nPotent **enzyme inducer** (incl. autoinduction) — reduces COC, warfarin, etc.\n**Hyponatraemia**, blood dyscrasias, rash."),
("Status epilepticus: first-line benzodiazepines in the community vs hospital?",
 "Community: **buccal midazolam 10 mg** (adult) or **rectal diazepam 10 mg**.\nHospital: **IV lorazepam 4 mg**, repeat once after 5–10 min.\nThen second line: **levetiracetam**, **phenytoin** or **valproate** IV."),
("Why is levodopa given with carbidopa or benserazide?",
 "They are **peripheral dopa-decarboxylase inhibitors** → less peripheral conversion to dopamine → **lower dose**, fewer side effects (nausea, hypotension)."),
("Parkinson's: why is timing of medicines critical, and which antiemetics to avoid?",
 "**Time-critical** — missed/late doses → rigidity, immobility, risk of **parkinsonism-hyperpyrexia syndrome**. Never stop abruptly.\nAvoid **metoclopramide, prochlorperazine, haloperidol**; use **domperidone** (or ondansetron)."),
("Dopamine agonists (ropinirole, pramipexole): important counselling?",
 "**Impulse control disorders** (gambling, hypersexuality, binge eating) and **sudden onset of sleep** — warn about driving."),
("Drugs for Alzheimer's disease (NICE)?",
 "Mild–moderate: **AChE inhibitors** — donepezil, galantamine, rivastigmine.\nModerate (if AChEI not tolerated) or severe: **memantine** (NMDA antagonist).\nAChEI caution: **bradycardia**, GI effects."),
("Opioid counselling: what should be co-prescribed?",
 "A **laxative** — usually stimulant + softener (e.g. **senna + docusate**/macrogol). Avoid bulk-forming.\nAlso warn about drowsiness and **driving law** (drug-driving)."),
("Opioid overdose — signs and antidote?",
 "**Pinpoint pupils**, **respiratory depression**, reduced consciousness.\nAntidote: **naloxone** IV/IM 400 micrograms, repeat as needed (short half-life — risk of re-narcotisation)."),
],

"Pharmacy Y3 – Antimicrobials & High-Risk Drugs": [
("Penicillin allergy: which history means you should avoid cephalosporins too?",
 "**Immediate hypersensitivity** (anaphylaxis, urticaria, angioedema) → avoid **all beta-lactams** (penicillins, cephalosporins, carbapenems).\nMinor non-urticarial rash only → cephalosporins can be used with caution."),
("Uncomplicated lower UTI in non-pregnant women (NICE NG109) — first-line options?",
 "**Nitrofurantoin 100 mg MR BD for 3 days** (if eGFR ≥45) or\n**Trimethoprim 200 mg BD for 3 days** (if low resistance risk).\nMen: same drugs for **7 days**."),
("Nitrofurantoin: renal function and pregnancy cautions?",
 "**Avoid if eGFR under 45** (short course may be used at 30–44 for resistant organisms).\nAvoid **at term** (neonatal haemolysis).\nCan cause brown urine; long-term → pulmonary and hepatic reactions."),
("Trimethoprim: key interactions/adverse effects?",
 "**Hyperkalaemia** (esp. with ACEi/ARB, spironolactone).\n**Folate antagonist** — avoid in 1st trimester; marrow toxicity with **methotrexate**.\nRaises creatinine (blocks secretion)."),
("Clarithromycin: key interactions?",
 "Potent **CYP3A4 inhibitor** → **simvastatin/atorvastatin** (rhabdomyolysis — withhold), **colchicine**, DOACs, ciclosporin, carbamazepine.\nAlso **QT prolongation**."),
("Fluoroquinolones (e.g. ciprofloxacin): MHRA warnings?",
 "**Tendinitis/tendon rupture**, **aortic aneurysm/dissection**, disabling long-lasting neuropsychiatric/musculoskeletal effects, **seizures** (esp. with NSAIDs), QT prolongation.\nReserve for when other antibiotics are inappropriate. Chelation with Ca/Fe/Mg/Zn."),
("High-risk antibiotics for C. difficile infection?",
 "**4 Cs**: **clindamycin**, **cephalosporins**, **co-amoxiclav**, **ciprofloxacin** (quinolones). Also broad-spectrum penicillins.\nPPIs also increase risk."),
("NICE first-line treatment for C. difficile infection?",
 "**Oral vancomycin 125 mg QDS for 10 days**.\nSecond line: **fidaxomicin**. Stop the causative antibiotic and PPIs where possible."),
("Doxycycline counselling?",
 "Swallow with a **full glass of water**, **sitting/standing upright** (oesophageal ulceration).\n**Photosensitivity** — avoid strong sunlight.\nSeparate from **antacids, iron, calcium, milk**.\nAvoid in **pregnancy** and **children under 12** (teeth staining)."),
("Rifampicin counselling?",
 "**Orange-red discolouration** of urine, tears, sweat — stains **soft contact lenses**.\nPotent **enzyme inducer** → reduces **combined oral contraceptive** efficacy (use alternative), warfarin, DOACs, etc.\nReport signs of liver disease."),
("Metronidazole counselling?",
 "**Avoid alcohol** during and for **48 hours** after the course (disulfiram-like reaction per BNF).\nMetallic taste. Enhances **warfarin**."),
("Flucloxacillin: important adverse effect?",
 "**Cholestatic jaundice/hepatitis** — can occur up to 2 months after stopping; risk higher in elderly and with courses over 14 days."),
("Warfarin INR targets?",
 "• AF, VTE treatment: **2.5** (range 2–3)\n• Recurrent VTE whilst on warfarin: **3.5**\n• Mechanical heart valves: depends on valve type/position (typically 2.5–3.5)."),
("Warfarin: INR 5–8 with no bleeding — management?",
 "**Withhold 1–2 doses** and **reduce maintenance dose**.\n(INR 5–8 with minor bleeding: stop and give IV vitamin K 1–3 mg.)"),
("Warfarin: INR over 8 with no bleeding — management?",
 "Stop warfarin; give **oral vitamin K (phytomenadione) 1–5 mg** (IV preparation given orally). Repeat if INR still high after 24 h. Restart when INR under 5."),
("Warfarin: major bleeding — management?",
 "Stop warfarin; **IV vitamin K 5 mg** + **prothrombin complex concentrate** (dried prothrombin complex; FFP if unavailable)."),
("DOAC reversal agents?",
 "• **Dabigatran** → **idarucizumab**\n• **Apixaban / rivaroxaban** → **andexanet alfa**"),
("Methotrexate: dosing safety and folic acid?",
 "Taken **ONCE WEEKLY** on the same day — fatal overdoses from daily dosing. Usually **2.5 mg tablets only**.\n**Folic acid 5 mg once weekly** on a **different day**."),
("Methotrexate: monitoring and warning signs?",
 "**FBC, LFTs, U&Es** every 1–2 weeks until stable, then every 2–3 months.\nReport **sore throat, fever, mouth ulcers, bruising** (marrow), **breathlessness/cough** (pneumonitis), nausea/abdominal pain (liver).\nAvoid **trimethoprim/co-trimoxazole**; caution NSAIDs."),
("Drugs that commonly cause hyperkalaemia?",
 "**ACE inhibitors, ARBs, spironolactone/eplerenone, amiloride, trimethoprim, heparins, NSAIDs, ciclosporin/tacrolimus**, potassium supplements."),
("Heparin: which haematological complication requires platelet monitoring?",
 "**Heparin-induced thrombocytopenia (HIT)** — immune-mediated, usually 5–10 days after starting; paradoxically **prothrombotic**. Check platelets per local policy; switch to non-heparin anticoagulant (e.g. argatroban)."),
("Allopurinol: important interaction?",
 "**Azathioprine / mercaptopurine** — allopurinol inhibits **xanthine oxidase** → toxic levels (marrow suppression). Reduce dose to ~25% or avoid.\nGout (NICE NG219): usually start **2–4 weeks after a flare settles**; titrate to serum urate **under 360 µmol/L** (under 300 if tophi/frequent flares)."),
],

"Pharmacy Y3 – UK Law & Practice": [
("Schedule 2 controlled drugs — examples and key requirements?",
 "e.g. **morphine, diamorphine, oxycodone, fentanyl, methadone, methylphenidate**.\n**CD register**, **safe custody**, full CD prescription requirements, destruction witnessed by authorised person."),
("Schedule 3 controlled drugs — examples?",
 "**Temazepam, buprenorphine, midazolam, tramadol, gabapentin, pregabalin, phenobarbital**.\nNo CD register needed; full CD prescription requirements apply.\n**Safe custody** for some (e.g. **temazepam, buprenorphine**) — but not midazolam, tramadol, gabapentinoids or phenobarbital."),
("Schedule 4 and 5 controlled drugs — examples?",
 "**Sch 4 Part 1**: benzodiazepines (except temazepam/midazolam), z-drugs, Sativex.\n**Sch 4 Part 2**: anabolic steroids.\n**Sch 5**: low-strength preparations, e.g. **codeine linctus, co-codamol 8/500, oral morphine 10 mg/5 mL**."),
("CD prescription requirements (Sch 2 & 3)?",
 "• Patient **name and address** (and age if under 12)\n• **Form** and **strength** (if more than one)\n• **Dose**\n• **Total quantity in words and figures** (or number of dosage units)\n• Prescriber's **signature, date, address**\n(Dental: 'for dental treatment only'.)"),
("Validity of prescriptions: POM vs Schedule 2–4 CDs?",
 "• POM: **6 months** from date (or appropriate date)\n• Sch 2, 3 and 4 CDs: **28 days**\n• Recommended maximum CD supply: **30 days**."),
("Emergency supply at the request of a patient — key conditions?",
 "Pharmacist must **interview the patient**, be satisfied of immediate need and previous prescribing.\n**Not Sch 1, 2 or 3 CDs** (except **phenobarbital for epilepsy**).\nMax usually **30 days**; **5 days** for Sch 4/5 CDs (and phenobarbital); smallest pack for creams, ointments and inhalers.\nRecord in **POM register**; label 'Emergency supply'."),
("Who are the GPhC and the RPS?",
 "**GPhC** — the **statutory regulator** for pharmacists, technicians and premises (Standards for Pharmacy Professionals).\n**RPS** — the **professional leadership body** (guidance, education, advocacy)."),
("Responsible Pharmacist (RP) regulations — key requirements?",
 "**RP notice** displayed (name, registration number); **RP record** kept.\nThe RP may be **absent for up to 2 hours** during pharmacy opening hours (contactable, able to return)."),
("Gillick competence vs Fraser guidelines?",
 "**Gillick**: whether an under-16 has sufficient **maturity and understanding** to consent to treatment.\n**Fraser guidelines**: specific criteria for giving **contraceptive/sexual health advice** to under-16s without parental consent."),
("What must be done when supplying sodium valproate to someone who could become pregnant?",
 "Dispense in the **manufacturer's original full pack** (MHRA 2023 law change), with the **patient card** and **PIL**; check they are on the **Pregnancy Prevention Programme** and using effective contraception."),
("Which medicines may be supplied under a Patient Group Direction (PGD)?",
 "Named POMs specified in a written direction for a defined **group of patients**, by named registered health professionals.\nNot for: unlicensed medicines; most CDs are restricted; dose adjustment of long-term conditions is not the intended use."),
("What is the 'Yellow Card' scheme, and what should be reported?",
 "MHRA scheme for reporting **suspected adverse drug reactions** and device incidents.\nReport **all suspected reactions to black triangle (▼) medicines**, and **serious reactions** to established medicines (and all in children)."),
("Black triangle (▼) — meaning?",
 "Medicine under **additional monitoring** (new active substance, new biological, new indication etc.) — report **all** suspected ADRs."),
("Isotretinoin — pharmacy requirements for people who can become pregnant?",
 "**Pregnancy Prevention Programme**: prescription valid **7 days**, max **30 days** supply, negative pregnancy test, effective contraception.\nAlso MHRA warnings on **psychiatric effects** and sexual dysfunction."),
("Key components of a structured medication review / consultation (e.g. for polypharmacy)?",
 "Establish patient's priorities, check **adherence**, **indications**, **effectiveness**, **safety** (ADRs, interactions, monitoring), **anticholinergic burden**, **deprescribing** opportunities; shared decision-making; follow-up plan (e.g. NICE NG5, STOPP/START)."),
],
}


def to_tsv(text):
    return text.replace("\t", " ").replace("\n", "<br>")


def write_files(outdir):
    os.makedirs(outdir, exist_ok=True)
    for name, cards in DECKS.items():
        path = os.path.join(outdir, name + ".txt")
        with open(path, "w", encoding="utf-8") as f:
            f.write("#separator:tab\n#html:true\n")
            for front, back in cards:
                f.write(to_tsv(front) + "\t" + to_tsv(back) + "\n")
        print(f"wrote {len(cards):3d} cards → {path}")


def inject(collection_path):
    ref = 978307200.0  # Swift Date reference (2001-01-01) in Unix time
    now = time.time() - ref
    with open(collection_path, encoding="utf-8") as f:
        lib = json.load(f)
    existing = {d["name"] for d in lib["decks"]}
    for name, cards in DECKS.items():
        if name in existing:
            print(f"skip (exists): {name}")
            continue
        deck_id = str(uuid.uuid4()).upper()
        lib["decks"].append({"id": deck_id, "name": name, "created": now,
                             "newPerDay": 20, "reviewsPerDay": 200})
        for i, (front, back) in enumerate(cards):
            t = now + i * 0.001
            lib["cards"].append({
                "id": str(uuid.uuid4()).upper(), "deckID": deck_id,
                "front": front, "back": back, "created": t, "modified": t,
                "state": "new", "due": t, "interval": 0, "ease": 2.5,
                "step": 0, "reps": 0, "lapses": 0, "suspended": False,
            })
        print(f"added {len(cards):3d} cards → {name}")
    tmp = collection_path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(lib, f)
    os.replace(tmp, collection_path)


def write_seed(path):
    data = [{"name": name, "cards": [list(c) for c in cards]} for name, cards in DECKS.items()]
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    print(f"wrote app seed → {path}")


if __name__ == "__main__":
    here = os.path.dirname(os.path.abspath(__file__))
    write_files(os.path.join(here, "pharmacy-year3"))
    write_seed(os.path.join(here, "..", "seed", "pharmacy-y3.json"))
    if len(sys.argv) == 3 and sys.argv[1] == "--inject":
        inject(os.path.expanduser(sys.argv[2]))
