// The strengths questionnaire (IPIP-VIA-R, 96 items, public domain), copied from data/strengths/*.json.
// Bluemke, Partsch, Saucier & Lechner (2023), Human Character in the IPIP, Rev. 2.00, Table 7.
// p: position, t: text as written by the authors, c: strength code, k: + or - (reverse-scored).
// A unit test checks this copy against the JSON files. Changes from Fit: 12 pages of 8, no attention checks.

export const ITEMS = [
  {"p":1,"t":"Am not considered to have new and different ideas.","c":"ORI","k":"-"},
  {"p":2,"t":"Have taken frequent stands in the face of strong opposition.","c":"VAL","k":"+"},
  {"p":3,"t":"Do not easily share my feelings with others.","c":"LOV","k":"-"},
  {"p":4,"t":"Am rarely aware of the natural beauty in the environment.","c":"APP","k":"-"},
  {"p":5,"t":"Try to respond with understanding when someone treats me badly.","c":"FOR","k":"+"},
  {"p":6,"t":"Am not good at working with a group.","c":"TEA","k":"-"},
  {"p":7,"t":"Am not all that curious about the world.","c":"CUR","k":"-"},
  {"p":8,"t":"Don't quit a task before it is finished.","c":"PEV","k":"+"},
  {"p":9,"t":"Get impatient when others talk to me about their problems.","c":"KIN","k":"-"},
  {"p":10,"t":"Express my thanks to those who care about me.","c":"GRA","k":"+"},
  {"p":11,"t":"Like to stand out in a crowd.","c":"MOD","k":"-"},
  {"p":12,"t":"Treat all people equally.","c":"EQU","k":"+"},
  {"p":13,"t":"Don't tend to think things through critically.","c":"JUD","k":"-"},
  {"p":14,"t":"Don't know how to handle myself in a new social situation.","c":"SIQ","k":"-"},
  {"p":15,"t":"Am trusted to keep secrets.","c":"INT","k":"+"},
  {"p":16,"t":"Have difficulty getting others to work together.","c":"LEA","k":"-"},
  {"p":17,"t":"Don't like to learn new things.","c":"LER","k":"-"},
  {"p":18,"t":"Awaken with a sense of excitement about the day's possibilities.","c":"ZES","k":"+"},
  {"p":19,"t":"Am not known for my sense of humor.","c":"HUM","k":"-"},
  {"p":20,"t":"Am a highly disciplined person.","c":"REG","k":"+"},
  {"p":21,"t":"Expect the worst.","c":"HOP","k":"-"},
  {"p":22,"t":"Am not good at figuring out what really matters.","c":"PER","k":"-"},
  {"p":23,"t":"Believe it is always better to be safe than sorry.","c":"PRU","k":"+"},
  {"p":24,"t":"Am a spiritual person.","c":"SPI","k":"+"},
  {"p":25,"t":"Come up with new ways to do things.","c":"ORI","k":"+"},
  {"p":26,"t":"Do not stand up for my beliefs.","c":"VAL","k":"-"},
  {"p":27,"t":"Know that there are people in my life who care as much for me as for themselves.","c":"LOV","k":"+"},
  {"p":28,"t":"Experience deep emotions when I see beautiful things.","c":"APP","k":"+"},
  {"p":29,"t":"Hold grudges.","c":"FOR","k":"-"},
  {"p":30,"t":"Am an extremely loyal person.","c":"TEA","k":"+"},
  {"p":31,"t":"Am excited by many different activities.","c":"CUR","k":"+"},
  {"p":32,"t":"Don't finish what I start.","c":"PEV","k":"-"},
  {"p":33,"t":"Am never too busy to help a friend.","c":"KIN","k":"+"},
  {"p":34,"t":"Am an extremely grateful person.","c":"GRA","k":"+"},
  {"p":35,"t":"Don't brag about my accomplishments.","c":"MOD","k":"+"},
  {"p":36,"t":"Take advantage of others.","c":"EQU","k":"-"},
  {"p":37,"t":"Don't think about different possibilities when making decisions.","c":"JUD","k":"-"},
  {"p":38,"t":"Have trouble guessing how others will react.","c":"SIQ","k":"-"},
  {"p":39,"t":"Keep my promises.","c":"INT","k":"+"},
  {"p":40,"t":"Am good at helping people work well together.","c":"LEA","k":"+"},
  {"p":41,"t":"Don't read nonfiction books for fun.","c":"LER","k":"-"},
  {"p":42,"t":"Am described as grumpy.","c":"ZES","k":"-"},
  {"p":43,"t":"Use laughter to brighten the days of others.","c":"HUM","k":"+"},
  {"p":44,"t":"Forego things that are bad for me in the long run even if they make me feel good in the short run.","c":"REG","k":"+"},
  {"p":45,"t":"Can find the positive in what seems negative to others.","c":"HOP","k":"+"},
  {"p":46,"t":"Have a mature view on life.","c":"PER","k":"+"},
  {"p":47,"t":"Act before thinking through the consequences.","c":"PRU","k":"-"},
  {"p":48,"t":"Feel that life has no meaning.","c":"SPI","k":"-"},
  {"p":49,"t":"Am an original thinker.","c":"ORI","k":"+"},
  {"p":50,"t":"Don't hesitate to express an unpopular opinion.","c":"VAL","k":"+"},
  {"p":51,"t":"Can express love to someone else.","c":"LOV","k":"+"},
  {"p":52,"t":"Fail to notice beauty until others comment on it.","c":"APP","k":"-"},
  {"p":53,"t":"Allow others to make a fresh start.","c":"FOR","k":"+"},
  {"p":54,"t":"Support my teammates or fellow group members.","c":"TEA","k":"+"},
  {"p":55,"t":"Can find something of interest in any situation.","c":"CUR","k":"+"},
  {"p":56,"t":"Finish things despite obstacles in the way.","c":"PEV","k":"+"},
  {"p":57,"t":"Go out of my way to cheer up people who appear down.","c":"KIN","k":"+"},
  {"p":58,"t":"Feel no gratitude to others.","c":"GRA","k":"-"},
  {"p":59,"t":"Like to talk about myself.","c":"MOD","k":"-"},
  {"p":60,"t":"Believe that everyone's rights are equally important.","c":"EQU","k":"+"},
  {"p":61,"t":"Weigh the pros and the cons.","c":"JUD","k":"+"},
  {"p":62,"t":"Am good at sensing what others are feeling.","c":"SIQ","k":"+"},
  {"p":63,"t":"Lie to get myself out of trouble.","c":"INT","k":"-"},
  {"p":64,"t":"Am not good at taking charge of a group.","c":"LEA","k":"-"},
  {"p":65,"t":"Am a true life-long learner.","c":"LER","k":"+"},
  {"p":66,"t":"Look forward to each new day.","c":"ZES","k":"+"},
  {"p":67,"t":"Am not fun to be with.","c":"HUM","k":"-"},
  {"p":68,"t":"Let myself be taken over by urges to spend or eat too much.","c":"REG","k":"-"},
  {"p":69,"t":"Remain hopeful despite challenges.","c":"HOP","k":"+"},
  {"p":70,"t":"Am rarely consulted for advice by others.","c":"PER","k":"-"},
  {"p":71,"t":"Like taking risks.","c":"PRU","k":"-"},
  {"p":72,"t":"Believe that each person has a purpose in life.","c":"SPI","k":"+"},
  {"p":73,"t":"Have no special urge to do something original.","c":"ORI","k":"-"},
  {"p":74,"t":"Don't speak my mind freely when there might be negative results.","c":"VAL","k":"-"},
  {"p":75,"t":"Have difficulty accepting love from anyone.","c":"LOV","k":"-"},
  {"p":76,"t":"Feel it's important to live in a world of beauty.","c":"APP","k":"+"},
  {"p":77,"t":"Find it hard to forgive others.","c":"FOR","k":"-"},
  {"p":78,"t":"Prefer to do everything alone.","c":"TEA","k":"-"},
  {"p":79,"t":"Have few interests.","c":"CUR","k":"-"},
  {"p":80,"t":"Give up easily.","c":"PEV","k":"-"},
  {"p":81,"t":"Am only kind to others if they have been kind to me.","c":"KIN","k":"-"},
  {"p":82,"t":"Find few things in my life to be grateful for.","c":"GRA","k":"-"},
  {"p":83,"t":"Would never be described as arrogant.","c":"MOD","k":"+"},
  {"p":84,"t":"Treat others differently if I don't like them.","c":"EQU","k":"-"},
  {"p":85,"t":"Am valued by my friends for my good judgment.","c":"JUD","k":"+"},
  {"p":86,"t":"Know what to say to make people feel good.","c":"SIQ","k":"+"},
  {"p":87,"t":"Cheat on people who have trusted me.","c":"INT","k":"-"},
  {"p":88,"t":"Am told that I am a strong but fair leader.","c":"LEA","k":"+"},
  {"p":89,"t":"Am thrilled when I learn something new.","c":"LER","k":"+"},
  {"p":90,"t":"Don't have much energy.","c":"ZES","k":"-"},
  {"p":91,"t":"Keep my sense of humor even in gloomy situations.","c":"HUM","k":"+"},
  {"p":92,"t":"Give in to my urges.","c":"REG","k":"-"},
  {"p":93,"t":"Often think about the possibility of negative outcomes that are not likely to occur.","c":"HOP","k":"-"},
  {"p":94,"t":"Am considered to be a wise person.","c":"PER","k":"+"},
  {"p":95,"t":"Make careful choices.","c":"PRU","k":"+"},
  {"p":96,"t":"Do not believe in a universal power or a God.","c":"SPI","k":"-"},
];

export const NAMES = {
  "APP": "Appreciation of Beauty & Excellence",
  "CUR": "Curiosity",
  "EQU": "Equity / Fairness",
  "FOR": "Forgiveness",
  "GRA": "Gratitude",
  "HOP": "Hope",
  "HUM": "Humor",
  "INT": "Integrity / Honesty",
  "JUD": "Judgment",
  "KIN": "Kindness",
  "LEA": "Leadership",
  "LER": "Love of Learning",
  "LOV": "Love (capacity to love and be loved)",
  "MOD": "Modesty",
  "ORI": "Originality / Creativity",
  "PER": "Perspective",
  "PEV": "Perseverance (Industry)",
  "PRU": "Prudence",
  "REG": "Self-Regulation (Self-Control)",
  "SIQ": "Social Intelligence",
  "SPI": "Spirituality / Religiousness",
  "TEA": "Teamwork (Citizenship)",
  "VAL": "Valor / Bravery",
  "ZES": "Zest / Vitality"
};

// One plain line on what each strength means (written for Personal IO; also in strength_labels.json).
export const MEANINGS = {
  "APP": "You notice and enjoy beauty and skill: in nature, in art, in work done really well.",
  "CUR": "You want to know more. New questions, places and ideas pull you in.",
  "EQU": "You treat people the same and give everyone a fair chance.",
  "FOR": "You let go of hurt and give people a second chance.",
  "GRA": "You notice the good things in your life and say thank you for them.",
  "HOP": "You expect good things ahead and work to make them happen.",
  "HUM": "You like to laugh and you bring lightness to the people around you.",
  "INT": "You tell the truth and act the way you speak.",
  "JUD": "You think things through, look at every side and change your mind when the facts say so.",
  "KIN": "You help people and do good things for them without being asked.",
  "LEA": "You organize a group, keep it together and help it get things done.",
  "LER": "You enjoy learning new skills and knowledge, on your own or with others.",
  "LOV": "You value close relationships and let people be close to you.",
  "MOD": "You let your work speak for itself and do not look for the spotlight.",
  "ORI": "You come up with new and useful ways of doing things.",
  "PER": "You see the bigger picture, and people come to you for advice.",
  "PEV": "You finish what you start and keep going when it gets hard.",
  "PRU": "You plan with care and avoid risks you do not need to take.",
  "REG": "You manage what you feel and do: habits, impulses and moods.",
  "SIQ": "You read what people feel and know what to do with people.",
  "SPI": "You have a sense of purpose and meaning that guides what you do.",
  "TEA": "You do your share in a group and stay loyal to it.",
  "VAL": "You speak up and act for what is right, even when it is hard or scary.",
  "ZES": "You go at life with energy and excitement."
};

export const CONFIG = {
  "missing_limit": 10,
  "low_effort": {
    "same_value_share": 0.9,
    "min_sd": 0.5
  },
  "ars": {
    "yes_saying": 3.75,
    "no_saying": 2.25
  },
  "min_seconds_per_item": 1.5,
  "min_answers_per_strength": 3,
  "tier": {
    "size": 5,
    "tie_window": 0.25,
    "max_size": 7
  },
  "levels": [
    {
      "min": 4.5,
      "id": "very_characteristic"
    },
    {
      "min": 3.75,
      "id": "characteristic"
    },
    {
      "min": 3,
      "id": "moderate"
    },
    {
      "min": 2.25,
      "id": "less_characteristic"
    },
    {
      "min": 1,
      "id": "rarely_characteristic"
    }
  ],
  "low_modesty_threshold": 3.75,
  "min_retest_days": 14,
  "items_per_page": [
    8,
    8,
    8,
    8,
    8,
    8,
    8,
    8,
    8,
    8,
    8,
    8
  ],
  "attention_checks": {
    "enabled": false,
    "checks": [
      {
        "id": "attn1",
        "page": 3,
        "expected": 4
      },
      {
        "id": "attn2",
        "page": 7,
        "expected": 4
      }
    ]
  }
};
