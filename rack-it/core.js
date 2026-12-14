
const APP_ID = "rack-it";
document.getElementById("version").textContent = "v" + APP_VERSION;
document.getElementById("versionMore").textContent = "v" + APP_VERSION;

const $ = id => document.getElementById(id);
const el = {};
["gate","gateErr","playerList","noPlayers","addPlayerBtn",
 "scrGate","scrRatings","scrPerson","scrMatches","scrSummary","scrMore","scrAbout","tabbar",
 "perHead","perAbout","perEdit","perCue","perCueEdit","perRecord","perMatches","perBack",
 "tFab","setupTour","setupTourWho","setupTourWhat","setupTourOff","sumTour","sumBack","sumWinner","sumMeta","sumClub","sumScore","sumZargo","sumRacks","sumCopyText","sumCopy",
 "aboutBtn","aboutBack","versionMore",
 "pform","pfTitle","pfFields","pfName","pfColours","pfZargoRow","pfZargo","pfNote","pfSave","pfCancel","pfOwnerNote",
 "scrSetup","scrLive","pickA","pickB","modes","lenRow","lenLabel","racksIn",
 "targetsRow","tgtA","tgtB","tgtALabel","tgtBLabel","setupHint","setupWarn","startBtn","hcpOdds",
 "foldLen","foldHcp","lenHead","hcpHead","lenSummary","hcpSummary","goldLen","hcps","raceForm","formTargets","formStart","raceNLabel",
 "sideA","sideB","nameA","nameB","rawA","rawB","subA","subB","lead","leadFill","controls",
 "rackNo","breakFlip","rack","undo","next","end","sumDelete","sumDeleteNote","sumRate","sumRateNote","ownerNote",
 "done","doneTitle","doneBody","doneZargo","doneNext","doneAnyway","doneBack","signInBig",
 "watchBanner","liveBar","liveWho","resumeBtn","importFile",
 "histList",
 "impChoice","impInfo","impMerge","impReplace","impCancel",
 "pfEst","estRef","estRefName","estRefScore","estNewScore","estOut","pfDelete","pfShared",
 "games","foldGame","gameHead","gameName","raceLen","raceNRow","raceN","winArea","drop","goldChip","doneExtra",
 "rebuild","rbInfo","rbList","rbNote","rbApply","rbCancel","rebuildBtn",
 "pendBar","pendWho","pendGo","pendNo","perClaim","perClaimNote",
 "inCard","inWho","inWhat","inOpen","whoChips","liveMore","presence","echo","scoringFor","scoringWho","matchbar",
 "drillCard","drillCardWho","drillCardWhat","drillCardOpen","pickALabel","pickColB","matchSettings","perSpotHead","perSpot",
 "scrDrill","drillHead","drillAvg","drillSoFar","drillRuns","drillAsk","spotGrid","drillUndo","drillEnd",
 "drillDone","drillDoneTitle","drillDoneAvg","drillDoneBody","drillAgain","drillDoneOk",
 "scrDrillSum","dsBack","dsHead","dsAvg","dsMeta","dsLine","dsRuns","dsDelete","dsDeleteNote",
 "tourCards","toursBtn","toursSum","scrTours","toursBack","tourList","noTours","tourStartBtn",
 "scrTourNew","tnBack","tnSettings","tnCount","tnChips","tnHint","tnOpen","scrTour","tTitle","tBack","tBody","tFoot"
].forEach(id => el[id] = $(id));

function buzz(ms){ if(navigator.vibrate) navigator.vibrate(ms); }

// Taps come off pointerup (ui.tap) and careful things are a 600ms hold (ui.hold, DESIGN §5): End,
// and deleting a match or a player. The live screen's controls forgive a sloppy tap mid-game,
// as they always have: 40px of movement, not 14.
const LOOSE = { slop: 40 };

const SPOT_MAX = 9;

export { APP_ID, LOOSE, SPOT_MAX, buzz, el };
