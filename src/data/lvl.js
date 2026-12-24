// The LVL wording. Nothing here comes from a published paper.
export const layers = [
  {
    id: 'ligaments', letter: 'L', name: 'Ligaments', verb: 'Support', colour: 'blue',
    lead: 'What holds the face up.',
    body: 'Think of the face as a tent. Ligaments are the pegs, in eight areas.',
    question: 'Is the anchoring still doing its job?',
    why: 'If support has gone, anything added on top has less to rest on.',
  },
  {
    id: 'volume', letter: 'V', name: 'Volume', verb: 'Restore', colour: 'gold',
    lead: 'What the face has lost, and only that.',
    body: 'The face loses deep volume with age. Not everyone loses it, and not every area needs treating.',
    question: 'Where has volume gone, and where is it still fine?',
    why: 'If nothing is missing, nothing is added.',
  },
  {
    id: 'lift', letter: 'L', name: 'Lift', verb: 'Reposition', colour: 'ink',
    lead: 'Where the tissue has dropped to.',
    body: 'Filling a face that has dropped makes it bigger, not higher. The last step is moving tissue back toward where it sat.',
    question: 'Does this need filling, or does it need moving?',
    why: 'If it needs moving, filling it will not help.',
  },
];
// id, name, description. The LVL page shows the names only. It no longer shows the descriptions; they are kept here in case they are wanted again.
export const ligaments = [
  ['upper', 'Upper face', 'The first anchor, above the outer brow.'],
  ['eye-side', 'Side of the eye', 'A strong anchor beside the eye.'],
  ['eye-under', 'Under the eye', 'Follows the curve of the lower lid.'],
  ['eye-cheek', 'Eye to cheek', 'Runs from under the eye down to the cheek.'],
  ['middle', 'Middle of the face', 'Holds the centre of the cheek.'],
  ['mouth', 'Corner of the mouth', 'Where the fold beside the mouth begins.'],
  ['jawline', 'Jawline', 'Where the lower face meets the jaw.'],
  ['jaw-angle', 'Jaw angle', 'Below the ear, at the back of the jaw.'],
];
export const zones = [
  ['under-eye', 'Under the eyes'], ['nose', 'Around the nose'], ['mouth-chin', 'Corner of the mouth and chin'], ['temple', 'Temples'], ['side', 'Side of the face'],
];
// the arrows on the 3D head, in the order they are drawn
export const lifts = ['Jawline', 'Cheek', 'Brow', 'Side of the face'];
