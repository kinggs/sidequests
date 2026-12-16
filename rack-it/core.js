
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


const GAME_LABEL = { league: "11-Point-Nine", golden: "Golden-Nine", standard: "Trad-Nine",
  eight: "Trad-Eight", tenpoint: "Ten-Point-Eight" };
// Picker order: the three nine-ball games, then the two 8-ball ones.
const GAME_ORDER = ["standard", "golden", "league", "eight", "tenpoint"];
// Two sentences a game, for the picker: what it is, then how it's scored. Broad brushstrokes —
// the rules in full are SPEC §2.
// One line a game for the dropdown's own rows, so all five fit a screen; the two sentences go
// under the row once a game is chosen.
const GAME_GIST = {
  standard: "Pot 1 to 9 in order \u00b7 one rack, one win",
  golden:   "Nine-ball \u00b7 10, 7 or 4 for the win, fouls score",
  league:   "Nine-ball \u00b7 every ball scores, 11 a rack",
  eight:    "Your group, then the 8 \u00b7 one rack, one win",
  tenpoint: "Your group, then the 8 \u00b7 10 points a rack"
};
const GAME_BLURB = {
  standard: "Nine-ball as the club plays it: pot 1 to 9 in order and the 9 wins the rack. One rack is one rack, in a race, breaks alternating.",
  golden:   "Nine-ball that pays for how you win: 10 for a break and run, 7 for a table run, 4 for any other win. Fouls hand the other player points, and a third foul loses the rack.",
  league:   "The house nine-ball: every ball scores, 1 each and 3 for the 9, so a rack is worth 11 points. Play on until all nine balls are off the table.",
  eight:    "8-ball as the club plays it: clear your group, then the 8 in a called pocket. One rack is one rack, in a race, breaks alternating.",
  tenpoint: "8-ball scored by points: the winner takes 10, the loser 1 for each ball of their own group that's down. Matches run to a set number of racks."
};
// Drills (2.27.0, SPEC §2.5): solo, scored by the run and tracked over time. They sit under the
// five games in the dropdown and never touch a rating. Spot 9: the object ball on the spot, pot
// 1 to 9 in a row; a miss ends the run and its score is how many went in, 0 to 9. The drill's
// score is the average a run, so a 3.6 drill can be beaten next week.
const DRILL_LABEL = { spot9: "Spot 9" };
const DRILL_ORDER = ["spot9"];
const DRILL_GIST = { spot9: "Solo drill \u00b7 1 to 9 off the spot, a miss ends the run" };
const DRILL_BLURB = { spot9: "On your own: put each ball on the spot and pot 1 to 9 in a row. A miss ends the run, and its score is how many went in. Play as many runs as you like; the drill scores your average a run." };
const isDrill = g => !!DRILL_LABEL[g];
const SPOT_MAX = 9;

export { APP_ID, DRILL_BLURB, DRILL_GIST, DRILL_LABEL, DRILL_ORDER, GAME_BLURB, GAME_GIST, GAME_LABEL, GAME_ORDER, LOOSE, SPOT_MAX, buzz, el, isDrill };
