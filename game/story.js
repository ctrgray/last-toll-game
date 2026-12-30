'use strict';
// Words of the game. Reading this file spoils the story.
const STORY = {
  title: 'The Last Toll',
  // Shown before each chapter: what the hero still knows.
  cards: [{
    n: 'I',
    t: 'The Weald Road',
    k: ['My name is Rowan Ash. I keep the king’s woods.',
      'My sister is Linnet. She is fourteen, and rings the bells at Castle Morrow.',
      'She hums when she is frightened.', 'Our mother baked honey bread on Sundays.',
      'Linnet wrote to me nine days ago. I am going to bring her home.'
    ]
  }, {
    n: 'II',
    t: 'The Drowned Mere',
    k: ['My name is Rowan Ash. I keep the king’s woods.',
      'My sister is Linnet. She rings the bells at Castle Morrow.', 'She hums when she is frightened.',
      'Our mother baked bread on Sundays.', 'I am going to bring her home.'
    ]
  }, {
    n: 'III',
    t: 'Castle Morrow',
    k: ['My name is Rowan. I keep the woods.', 'My sister rings the bells at the castle.', 'Someone used to hum.',
      'There was a smell on Sundays. Something warm.', 'I am going to bring her home.'
    ]
  }, {
    n: 'IV',
    t: 'The Undercroft',
    k: ['My name is Rowan.', 'There is a girl in the bell tower.', 'I am going to bring her', '']
  }, {
    n: 'V',
    t: 'The Ninth Bell',
    k: ['My name is written on the letter in my coat.', 'Climb.']
  }],
  // Linnet's letter as the hero can still read it, chapter by chapter
  letter: [
    'Rowan,\n\nThey have made me bell-ringer! I have a room at the top of the tower and I can see your woods from it.\n\nBut something is wrong with the great bell. Lord Morrow has a new one, cast in the summer, and each time it tolls the people here forget something. A word first. Then a name. Cook forgot how to eat.\n\nIt has rung eight times. I will not let it ring a ninth.\n\nPlease come. You always come.\n\nYour Linnet',
    'Rowan,\n\nThey have made me bell-ringer! I have a room at the top of the tower and I can see your woods from it.\n\nBut something is wrong with the great bell. Each time it tolls the people here forget something. A word first. Then a name.\n\nI will not let it ring a ninth.\n\nPlease come. You always come.\n\nYour Linnet',
    'Rowan,\n\nThey have made me bell-ringer. I have a room at the top of the tower and I can see ~~~~ ~~~~~ from it.\n\nSomething is wrong with the great bell. Each time it tolls the people here forget ~~~~~~~~~.\n\nPlease come. You always ~~~~.\n\nYour L~~~~~',
    'Rowan,\n\n~~~~ ~~~~ made me bell-ringer. ~ ~~~~ ~ ~~~~ at the top of the tower ~~~ ~ ~~~ ~~~ ~~~~ ~~~~~ ~~~~ ~~.\n\n~~~~~~~~~ ~~ ~~~~~ ~~~~ ~~~ ~~~~~ ~~~~.\n\nPlease come. ~~~ ~~~~~~ ~~~~.\n\n~~~~ ~~~~~~',
    'Rowan,\n\n~~~~ ~~~~ ~~~~ ~~ ~~~~~~~~~~~.\n\n~~~~~~~~~ ~~ ~~~~~ ~~~~ ~~~ ~~~~~ ~~~~.\n\nPlease come.\n\n~~~~ ~~~~~~'
  ],
  notes: {
    cart: ['A carter’s slate',
      'Three barrels salt fish, two of ale, for the castle.\n\nWheel broke at the shrine. Went to ask the woodcutter for help. He was standing in his yard, smiling at the fence. He had a candle burning where his eyes should be.\n\nI am leaving the ale.'
    ],
    shrine: ['Words cut in the shrine',
      'TRAVELLER, THE ROAD IS DARK.\n\nTAKE THE BOW. TAKE THE QUIVER.\nIT WILL NEVER RUN EMPTY.\n\nYOU WILL BE ASKED FOR NOTHING\nTHAT YOU WILL MISS.'
    ],
    sexton: ['The sexton’s book',
      'Dug no graves this month. Nobody is dying.\n\nThe miller walked in yesterday and lay down in an open one. I asked him what he was doing. He said he had forgotten what comes after being tired.\n\nI shut the gate and hung three ward-lamps on the yews. While they burn, the hollow ones stay on that side of it. Put them out only if you mean to go through.'
    ],
    wood: ['A child’s chalk marks',
      'one bell — da forgot the dog’s name\ntwo bells — da forgot the dog\nthree bells — da forgot how to be cross\nfour bells — da forgot me\n\nLinnet from the tower says write your names down so they stay. so. I am Pim. I am Pim. I am Pim.'
    ],
    ferry: ['Ferryman’s notice',
      'FERRY SUSPENDED by order of Lord Morrow until the water goes down.\n\n(Under it, in another hand:)\nThe water is not going down. The mere has forgotten where its edges are.'
    ],
    miller: ['A letter, never sent',
      'My lord Edric,\n\nYou ask what your bargain has cost us. I will tell you while I can.\n\nThe plague passed over every house from here to the river. Not one of us sickened. You kept your word and the tall stranger kept his.\n\nBut last night I sat across from a woman at my own table, and she was crying, and I did not know why, or who she was.\n\nWas that the price?'
    ],
    toll: ['The toll-board',
      'TOLLS OF THIS BRIDGE\n\nA man on foot . . . . . one memory\nA man with a cart . . . two\nA child . . . . . . . . . . nothing, for they have so few\n\nNO COIN ACCEPTED.'
    ],
    steward: ['The steward’s ledger',
      'Item: the new bell. Bronze, nine hundredweight. Maker: none given. Cost: none given.\nItem: the feast to welcome it. Two hundred places.\nItem: the feast. Two hundred places.\nItem: the feast.\nItem: the feast.\n\nThey are still sitting there. They are waiting for somebody to tell them it is over.'
    ],
    lady: ['Lord Morrow’s confession',
      'My wife died of the plague in spring. The stranger came to the gate that night. He had a bell where his head should be, and very good manners.\n\nHe said: I can shut the sickness out. I ask only for what nobody will miss.\n\nHe took my grief first. I thanked him. Then I looked at her portrait, and could not think who she was.\n\nNine tolls, he said, and the debt is paid. On the ninth he keeps everything.'
    ],
    cook: ['Pinned to the kitchen door',
      'COOK. This is a SPOON. Eat with it.\nThis is BREAD.\nYou like bread.\nYour name is Marguerite and you sing.\n\n— L.'
    ],
    aldous: ['The chaplain’s sermon',
      'They are not dead. I must keep telling myself so. They have only forgotten how to be anything else.\n\nWhen one is struck down it sleeps. I have seen it. The candle goes out and the face is a face again. If the bell were broken, I believe they would wake.'
    ],
    rhyme: ['A rhyme on the wall',
      'Linnet’s lullaby, for when it is dark:\n\nOne for the cellar,\nOne for the star,\nStep down, step down,\nAnd home you are.'
    ],
    rope: ['Scratched beside the stair',
      'I have tied the rope to my own two wrists. While I hold it, it cannot ring.\n\nHe came and stood on the stair and asked me very politely to let go. He says he cannot touch me. He says he can wait.\n\nNine days. My hands hurt.\n\nHe says somebody is bringing him the last of what he needs.'
    ],
    names: ['The Book of Names',
      'Every name in Castle Morrow, so that they can be given back.\n\nMarguerite, cook. She sings.\nTobias, miller. Afraid of geese.\nPim, seven. Has a dog called Button.\nBrother Aldous, chaplain. Snores.\nLord Edric Morrow. He was only sad.\n. . .\n\nand on the last page, larger than all the others:\n\nROWAN ASH, my brave Rowan. Hates turnips. Taught me to whistle. Always comes.'
    ]
  },
  lost: ['the way your mother laughed', 'your first dog', 'the taste of honey bread',
    'the song from the harvest fair', 'the winter the river froze', 'your father’s hands', 'how the attic smelled',
    'the name of your first friend', 'learning to whistle', 'the day you built the treehouse',
    'why you became a woodkeeper', 'the colour of your mother’s eyes', 'your eighth birthday',
    'the joke about the goose', 'the road home'
  ]
};
