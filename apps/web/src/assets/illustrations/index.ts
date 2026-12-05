import astonishedFace from './astonished-face.png';
import ballotBox from './ballot-box.png';
import books from './books.png';
import brain from './brain.png';
import calendar from './calendar.png';
import chessPawn from './chess-pawn.png';
import clappingHands from './clapping-hands.png';
import crossedSwords from './crossed-swords.png';
import crown from './crown.png';
import dash from './dash.png';
import dizzyFace from './dizzy-face.png';
import fire from './fire.png';
import fourLeafClover from './four-leaf-clover.png';
import gear from './gear.png';
import ghost from './ghost.png';
import handshake from './handshake.png';
import hourglass from './hourglass.png';
import key from './key.png';
import palette from './palette.png';
import partyPopper from './party-popper.png';
import people from './people.png';
import raisedHand from './raised-hand.png';
import redHeart from './red-heart.png';
import robot from './robot.png';
import sleeping from './sleeping.png';
import sparkles from './sparkles.png';
import speaker from './speaker.png';
import tearsOfJoy from './tears-of-joy.png';
import tomato from './tomato.png';
import trophy from './trophy.png';
import wavingHand from './waving-hand.png';

/** Bundled Fluent Emoji 3D illustrations (MIT, see ../CREDITS.md), by name. */
export const illustrations = {
  astonishedFace,
  ballotBox,
  books,
  brain,
  calendar,
  chessPawn,
  clappingHands,
  crossedSwords,
  crown,
  dash,
  dizzyFace,
  fire,
  fourLeafClover,
  gear,
  ghost,
  handshake,
  hourglass,
  key,
  palette,
  partyPopper,
  people,
  raisedHand,
  redHeart,
  robot,
  sleeping,
  sparkles,
  speaker,
  tearsOfJoy,
  tomato,
  trophy,
  wavingHand,
} as const;

export type IllustrationName = keyof typeof illustrations;
