/**
 * Text for the sample fixture: a few ESV verses (Scripture quotations are
 * from the ESV® Bible) and a bank of note sentences.
 */

export const SAMPLE_VERSES: Record<string, string> = {
  "Psalms|23|1": "The LORD is my shepherd; I shall not want.",
  "Psalms|23|2":
    "He makes me lie down in green pastures. He leads me beside still waters.",
  "Psalms|23|3":
    "He restores my soul. He leads me in paths of righteousness for his name’s sake.",
  "Psalms|23|4":
    "Even though I walk through the valley of the shadow of death, I will fear no evil, for you are with me; your rod and your staff, they comfort me.",
  "Psalms|23|5":
    "You prepare a table before me in the presence of my enemies; you anoint my head with oil; my cup overflows.",
  "Psalms|23|6":
    "Surely goodness and mercy shall follow me all the days of my life, and I shall dwell in the house of the LORD forever.",
  "Romans|8|1":
    "There is therefore now no condemnation for those who are in Christ Jesus.",
  "Romans|8|28":
    "And we know that for those who love God all things work together for good, for those who are called according to his purpose.",
  "Romans|12|1":
    "I appeal to you therefore, brothers, by the mercies of God, to present your bodies as a living sacrifice, holy and acceptable to God, which is your spiritual worship.",
  "Romans|12|2":
    "Do not be conformed to this world, but be transformed by the renewal of your mind, that by testing you may discern what is the will of God, what is good and acceptable and perfect.",
  "Psalms|119|11":
    "I have stored up your word in my heart, that I might not sin against you.",
  "Ephesians|2|8":
    "For by grace you have been saved through faith. And this is not your own doing; it is the gift of God,",
  "John|1|14":
    "And the Word became flesh and dwelt among us, and we have seen his glory, glory as of the only Son from the Father, full of grace and truth.",
  "Isaiah|40|31":
    "but they who wait for the LORD shall renew their strength; they shall mount up with wings like eagles; they shall run and not be weary; they shall walk and not faint.",
  "2 Corinthians|12|9":
    "But he said to me, “My grace is sufficient for you, for my power is made perfect in weakness.” Therefore I will boast all the more gladly of my weaknesses, so that the power of Christ may rest upon me.",
  "Philippians|4|7":
    "And the peace of God, which surpasses all understanding, will guard your hearts and your minds in Christ Jesus.",
  "Philippians|4|13": "I can do all things through him who strengthens me.",
  "Lamentations|3|22":
    "The steadfast love of the LORD never ceases; his mercies never come to an end;",
  "Lamentations|3|23":
    "they are new every morning; great is your faithfulness.",
  "Lamentations|3|24":
    "“The LORD is my portion,” says my soul, “therefore I will hope in him.”",
  "Lamentations|3|25":
    "The LORD is good to those who wait for him, to the soul who seeks him.",
  "Lamentations|3|26":
    "It is good that one should wait quietly for the salvation of the LORD.",
  "Joshua|1|9":
    "Have I not commanded you? Be strong and courageous. Do not be frightened, and do not be dismayed, for the LORD your God is with you wherever you go.",
  "Proverbs|3|5":
    "Trust in the LORD with all your heart, and do not lean on your own understanding.",
  "Hebrews|11|1":
    "Now faith is the assurance of things hoped for, the conviction of things not seen.",
  "1 John|4|19": "We love because he first loved us.",
};

/** Highlighted phrases: [book, chapter, verse, color, phrase]. */
export const SAMPLE_HIGHLIGHTS: [string, number, number, string, string][] = [
  [
    "Genesis",
    1,
    1,
    "blue",
    "In the beginning, God created the heavens and the earth.",
  ],
  [
    "Genesis",
    50,
    20,
    "yellow",
    "you meant evil against me, but God meant it for good",
  ],
  [
    "Exodus",
    14,
    14,
    "blue",
    "The LORD will fight for you, and you have only to be silent.",
  ],
  ["Deuteronomy", 31, 8, "yellow", "He will not leave you or forsake you."],
  [
    "Joshua",
    1,
    9,
    "orange",
    "Be strong and courageous. Do not be frightened, and do not be dismayed",
  ],
  ["Psalms", 23, 1, "blue", "The LORD is my shepherd; I shall not want."],
  ["Psalms", 23, 2, "green", "He leads me beside still waters."],
  ["Psalms", 23, 3, "green", "He restores my soul."],
  ["Psalms", 23, 4, "blue", "I will fear no evil, for you are with me"],
  ["Psalms", 23, 5, "orange", "my cup overflows."],
  [
    "Psalms",
    23,
    6,
    "yellow",
    "Surely goodness and mercy shall follow me all the days of my life",
  ],
  [
    "Psalms",
    27,
    1,
    "blue",
    "The LORD is my light and my salvation; whom shall I fear?",
  ],
  ["Psalms", 34, 8, "pink", "Oh, taste and see that the LORD is good!"],
  ["Psalms", 46, 10, "orange", "Be still, and know that I am God."],
  [
    "Psalms",
    51,
    10,
    "green",
    "Create in me a clean heart, O God, and renew a right spirit within me.",
  ],
  [
    "Psalms",
    103,
    12,
    "yellow",
    "as far as the east is from the west, so far does he remove our transgressions from us.",
  ],
  [
    "Psalms",
    119,
    105,
    "blue",
    "Your word is a lamp to my feet and a light to my path.",
  ],
  [
    "Proverbs",
    3,
    5,
    "orange",
    "Trust in the LORD with all your heart, and do not lean on your own understanding.",
  ],
  [
    "Isaiah",
    26,
    3,
    "green",
    "You keep him in perfect peace whose mind is stayed on you",
  ],
  [
    "Isaiah",
    40,
    31,
    "green",
    "they who wait for the LORD shall renew their strength",
  ],
  [
    "Isaiah",
    43,
    1,
    "pink",
    "Fear not, for I have redeemed you; I have called you by name, you are mine.",
  ],
  [
    "Jeremiah",
    29,
    11,
    "yellow",
    "plans for welfare and not for evil, to give you a future and a hope.",
  ],
  ["Lamentations", 3, 22, "yellow", "his mercies never come to an end;"],
  [
    "Micah",
    6,
    8,
    "orange",
    "to do justice, and to love kindness, and to walk humbly with your God",
  ],
  [
    "Zephaniah",
    3,
    17,
    "pink",
    "he will rejoice over you with gladness; he will quiet you by his love",
  ],
  [
    "Matthew",
    6,
    33,
    "orange",
    "seek first the kingdom of God and his righteousness",
  ],
  ["Matthew", 11, 28, "green", "I will give you rest."],
  ["John", 1, 14, "yellow", "full of grace and truth"],
  ["John", 10, 11, "blue", "I am the good shepherd."],
  ["John", 14, 27, "green", "Peace I leave with you; my peace I give to you."],
  ["John", 15, 5, "blue", "I am the vine; you are the branches."],
  [
    "Romans",
    5,
    8,
    "pink",
    "God shows his love for us in that while we were still sinners, Christ died for us.",
  ],
  ["Romans", 8, 1, "yellow", "There is therefore now no condemnation"],
  [
    "Romans",
    8,
    18,
    "yellow",
    "the sufferings of this present time are not worth comparing with the glory that is to be revealed to us.",
  ],
  ["Romans", 8, 28, "yellow", "all things work together for good"],
  ["Romans", 8, 39, "pink", "the love of God in Christ Jesus our Lord"],
  ["Romans", 12, 2, "green", "be transformed by the renewal of your mind"],
  [
    "2 Corinthians",
    5,
    17,
    "green",
    "if anyone is in Christ, he is a new creation.",
  ],
  ["2 Corinthians", 12, 9, "yellow", "My grace is sufficient for you"],
  [
    "Galatians",
    2,
    20,
    "pink",
    "It is no longer I who live, but Christ who lives in me.",
  ],
  [
    "Galatians",
    5,
    22,
    "green",
    "the fruit of the Spirit is love, joy, peace, patience, kindness",
  ],
  ["Ephesians", 2, 8, "yellow", "by grace you have been saved through faith"],
  [
    "Ephesians",
    3,
    18,
    "pink",
    "what is the breadth and length and height and depth",
  ],
  ["Philippians", 4, 6, "orange", "do not be anxious about anything"],
  [
    "Philippians",
    4,
    7,
    "green",
    "the peace of God, which surpasses all understanding",
  ],
  [
    "Philippians",
    4,
    13,
    "yellow",
    "I can do all things through him who strengthens me.",
  ],
  [
    "Hebrews",
    11,
    1,
    "blue",
    "faith is the assurance of things hoped for, the conviction of things not seen.",
  ],
  [
    "Hebrews",
    12,
    1,
    "orange",
    "let us run with endurance the race that is set before us",
  ],
  ["James", 1, 22, "orange", "be doers of the word, and not hearers only"],
  [
    "1 Peter",
    5,
    7,
    "yellow",
    "casting all your anxieties on him, because he cares for you.",
  ],
  [
    "1 John",
    1,
    9,
    "yellow",
    "If we confess our sins, he is faithful and just to forgive us our sins",
  ],
  ["1 John", 4, 19, "pink", "We love because he first loved us."],
  [
    "Revelation",
    21,
    4,
    "yellow",
    "He will wipe away every tear from their eyes",
  ],
];

/** Sentences notes are built from. Some carry the sample's word of the year. */
export const NOTE_SENTENCES = [
  "Grace isn’t the reward at the end of the road. It’s the road.",
  "Paul doesn’t say all things are good. He says they work together for good, and that’s grace doing the arranging.",
  "When I’m weakest the verse doesn’t change. I just finally believe it: his grace is enough.",
  "I keep coming back to how patient this chapter is with people who are slow to trust.",
  "The verbs here are all his: he leads, he restores, he prepares, and I mostly receive.",
  "Reading this slowly this morning, I noticed how often the promise comes before the command.",
  "There is a rhythm of lament and trust that runs all through these psalms, and it gives me words.",
  "This passage reminds me that waiting is not wasted time when it is waiting on him.",
  "The contrast between the first half and the second half of the chapter is the whole point.",
  "I wrote down three questions to bring to small group on Thursday about this section.",
  "Context matters here: the audience had just come out of exile and needed to hear this.",
  "Notice how the argument builds from verse to verse until it lands on hope.",
  "I underlined therefore twice, because everything before it is the reason for it.",
  "Mercy shows up again, new every morning, which is exactly how I need it.",
  "The cross-reference to Genesis made the whole story click for me this week.",
  "I had read this a dozen times and never seen the grace in the small details until now.",
  "Prayer for this week: that I would be a doer of the word and not only a hearer.",
  "The shepherd image is everywhere once you start looking for it, from Psalms to John.",
  "It strikes me that peace here is not a feeling but a guard set over the heart.",
  "Today I just sat with this verse and let it say what it says.",
  "The more I study Romans, the more it reads like one long sentence about grace.",
  "His strength made perfect in weakness is still the hardest promise for me to accept.",
  "Hope in this chapter isn’t wishful thinking; it is anchored in what God has already done.",
  "I want to remember how this felt when it finally made sense after weeks of reading it.",
  "The Hebrew for rest here is the same one used back in the creation account.",
  "Joy and suffering sit right next to each other in this letter without apology.",
  "Faith is described as assurance, which means it is something I can lean my weight on.",
  "This is where the story turns, and I love that it turns on a promise rather than a plan.",
];
