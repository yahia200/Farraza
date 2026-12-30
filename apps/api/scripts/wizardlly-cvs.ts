/**
 * The CVs of Wizardlly's applicants, by name. Someone who is not here applied without one: CVs are
 * optional on these forms. Keep them in step with the person's answers in seed-wizardlly.ts.
 *
 * Keywords of a job's Requirements are matched against this text, so what is written here decides who
 * meets them. Some deliberately miss a must-have. Plain ASCII, at most 95 characters a line.
 */
import type { Cv } from './cv-pdf.ts';

export const CVS: Record<string, Cv> = {
  // Fire Wizard
  'Ignatius Cinderfell': {
    headline: 'Senior Pyromancer',
    profile: ['Fire wizard with eleven years of professional casting and one remaining eyebrow.'],
    experience: [
      {
        role: 'Senior Pyromancer', place: 'Emberhall Theatre', years: '2020 to 2026',
        did: ['Cast every fireball in 340 shows without losing an audience member.', 'Trained six apprentices in pyromancy and in saying sorry to the curtains.'],
      },
      {
        role: 'Junior Fire Wizard', place: 'Cinder and Sons', years: '2015 to 2020',
        did: ['Lit forges, beacons and birthday cakes for the whole valley.', 'Wrote the fire safety checklist the guild still uses.'],
      },
    ],
    education: 'Diploma in Applied Pyromancy, Ashgate Academy, 2015',
    skills: 'Pyromancy, fireball control, fire safety charm (renewed 2026), bucket diplomacy',
  },
  'Seraphine Emberly': {
    headline: 'Festival Fire Artist',
    profile: ['I make fire do what the client asked for, at the volume the client asked for.'],
    experience: [
      {
        role: 'Lead Fire Artist', place: 'Lantern Guild', years: '2019 to 2026',
        did: ['Directed 2,000 floating lanterns a night for the midsummer festival.', 'Talked down a rogue lantern with calm pyromancy and a kind voice.'],
      },
      {
        role: 'Candle Keeper', place: 'Abbey of Quiet Flames', years: '2016 to 2019',
        did: ['Kept 900 candles lit through two winters and one small flood.'],
      },
    ],
    education: 'Certificate in Ceremonial Fire, Lantern Guild School, 2016',
    skills: 'Pyromancy, crowd events, fire safety, dragon small talk',
  },
  'Cornelius Ashby': {
    headline: 'Pyromancy Researcher',
    profile: ['Strong on the theory of fire. Looking for a role with more of the practice.'],
    experience: [
      {
        role: 'Research Fellow', place: 'Institute of Combustion', years: '2018 to 2026',
        did: ['Published four papers on fireball drift in crosswinds.', 'Ran the training dummy programme until the dummies ran out.'],
      },
    ],
    education: 'MA in Theoretical Pyromancy, Ashgate Academy, 2018',
    skills: 'Fireball modelling, lecture writing, incident reports',
  },
  'Wilhelmina Sparks': {
    headline: 'Kitchen Fire Wizard',
    profile: ['Seven years of small, useful, delicious fires.'],
    experience: [
      {
        role: 'Head of Toast', place: 'The Crooked Ladle', years: '2019 to 2026',
        did: ['Browned 400 slices each morning with close-range pyromancy.', 'Cut burnt toast complaints from daily to memorable.'],
      },
    ],
    education: 'Apprenticeship in Kitchen Charms, The Crooked Ladle, 2019',
    skills: 'Precision heat, snack logistics, working beside the Water team',
  },
  'Fennick Tallow': {
    headline: 'Campfire Host',
    profile: ['Enthusiastic beginner. Currently growing my eyebrows back.'],
    experience: [
      {
        role: 'Campfire Host', place: 'Pinewhistle Camp', years: '2024 to 2026',
        did: ['Lit the evening campfire, usually on purpose.', 'Told ghost stories, some of them to ghosts.'],
      },
    ],
    education: 'Evening course in Matches and Kindling, Pinewhistle, 2024',
    skills: 'Campfires, running, emailing while running',
  },
  'Ottilie Kindling': {
    headline: 'Independent Fire Consultant',
    profile: ['Discreet fire work for clients who prefer not to be named, by me or by the court.'],
    experience: [
      {
        role: 'Fire Consultant', place: 'Self-employed', years: '2017 to 2026',
        did: ['Provided pyromancy services to several places that were villages at the time.', 'Advised on fire safety, mostly afterwards.'],
      },
    ],
    education: 'LLB in Magical Liability, Northfield University, 2017',
    skills: 'Pyromancy, contracts, not discussing it',
  },
  'Elowen Ashfern': {
    headline: 'Candle Choir Conductor',
    profile: ['I conduct candles. They sing, they flicker, they finish together.'],
    experience: [
      {
        role: 'Conductor', place: 'Fernhollow Candle Choir', years: '2021 to 2026',
        did: ['Led 120 candles through a four-season concert programme.', 'Held the fire safety briefing before every performance.'],
      },
    ],
    education: 'BA in Music and Minor Flames, Fernhollow College, 2021',
    skills: 'Conducting, wax care, calm endings',
  },
  'Morgana Hearthstone': {
    headline: 'Head of Ovens and Open Flame',
    profile: ['Fifteen years of keeping large fires polite.'],
    experience: [
      {
        role: 'Head of Ovens', place: 'The Royal Bakery', years: '2016 to 2026',
        did: ['Ran nine enchanted ovens with pyromancy and firm encouragement.', 'Cut fire safety incidents from weekly to anecdotal.'],
      },
      {
        role: 'Hearth Keeper', place: 'Greywick Inn', years: '2011 to 2016',
        did: ['Kept one hearth burning for five years, including through a flood.'],
      },
    ],
    education: 'Diploma in Domestic Pyromancy, Ashgate Academy, 2011',
    skills: 'Pyromancy, oven whispering, fire safety, staying calm near flour',
  },
  'Magnus Coalridge': {
    headline: 'Fire Performer',
    profile: ['Fire is a conversation, and I do most of the talking.'],
    experience: [
      {
        role: 'Solo Act', place: 'Coalridge Live', years: '2018 to 2026',
        did: ['Closed every show with a fireball, including the ones held indoors.', 'Toured eleven towns. Welcome back in four.'],
      },
    ],
    education: 'Self-taught, against advice, 2018',
    skills: 'Fireball juggling, stage presence, leaving quickly',
  },
  'Rufus Scorchley': {
    headline: 'Freelance Fire Wizard',
    profile: ['Big results. Very big results.'],
    experience: [
      {
        role: 'Freelancer', place: 'Scorchley Solutions', years: '2015 to 2026',
        did: ['Cleared land for clients who had asked for a small bonfire.', 'Offered pyromancy by the hour and rebuilding by the month.'],
      },
    ],
    education: 'Ashgate Academy, left early at their request, 2015',
    skills: 'Pyromancy, wide open spaces, apology letters',
  },
  'Linnea Brandt': {
    headline: 'Theatre Flame Designer',
    profile: ['I make audiences gasp and insurers relax.'],
    experience: [
      {
        role: 'Flame Designer', place: 'The Gilded Phoenix Theatre', years: '2017 to 2026',
        did: ['Designed pyromancy cues for 60 productions and one very tense opera.', 'Trained every stagehand in fire safety, twice.'],
      },
    ],
    education: 'BA in Stage Magic, Fernhollow College, 2017',
    skills: 'Pyromancy, cue sheets, fire safety, talking to directors',
  },
  'Petra Flintlock': {
    headline: 'Forge Wizard',
    profile: ['I like my fires hot, small and exactly where I left them.'],
    experience: [
      {
        role: 'Forge Wizard', place: 'Ironmoor Smithy', years: '2019 to 2026',
        did: ['Held a forge at one steady heat for a 30-hour sword.', 'Taught pyromancy basics to smiths who had been guessing.'],
      },
    ],
    education: 'Apprenticeship in Forge Magic, Ironmoor, 2019',
    skills: 'Pyromancy, metalwork, bellows repair, night shifts',
  },
  'Edmund Smoulder': {
    headline: 'Safety Speaker',
    profile: ['I talk about fire so that you do not have to meet it.'],
    experience: [
      {
        role: 'Safety Officer', place: 'Tall Hat Society', years: '2018 to 2026',
        did: ['Gave 200 talks on fire safety and lost three hats.', 'Wrote the leaflet So You Are Slightly On Fire.'],
      },
    ],
    education: 'Certificate in Public Speaking, Mossbank College, 2018',
    skills: 'Fire safety, public speaking, spare hats',
  },
  'Theodora Wick': {
    headline: 'Candle Maker',
    profile: ['Third-generation candle maker, first to use a checklist.'],
    experience: [
      {
        role: 'Owner', place: 'Wick and Daughters', years: '2014 to 2026',
        did: ['Made 40,000 candles that burn for as long as the label says.', 'Added a fire safety card to every box after the incident.'],
      },
    ],
    education: 'Family workshop, 2014',
    skills: 'Wax, wicks, patience, stock lists',
  },
  'Casper Dimmock': {
    headline: 'Graduate Wizard',
    profile: ['Newly qualified and easily startled.'],
    experience: [
      {
        role: 'Lamp Lighter', place: 'Town of Little Glimmer', years: '2025 to 2026',
        did: ['Lit 60 street lamps each evening, most of them on the first try.'],
      },
    ],
    education: 'BA in General Wizardry, Northfield University, 2025',
    skills: 'Small flames, long ladders, asking for help',
  },

  // Potion Brewer
  'Hazel Brambleworth': {
    headline: 'Master Brewer',
    profile: ['Nine years at the cauldron. Everything labelled, nobody turned into anything.'],
    experience: [
      {
        role: 'Senior Brewer', place: 'The Guild of Simmerers', years: '2022 to 2026',
        did: ['Brewed 60 litres of healing draught a week for three hospitals.', 'Introduced labels in two languages and one set of pictures.'],
      },
      {
        role: 'Apprentice Brewer', place: 'Old Nan Fennel', years: '2017 to 2022',
        did: ['Learned herbology, patience and soup.', 'Took over the shop when Nan became a heron.'],
      },
    ],
    education: 'Guild Certificate in Advanced Brewing, 2022',
    skills: 'Healing draught, invisibility tonic, herbology, mandrake handling, very good soup',
  },
  'Tobias Merriweather': {
    headline: 'Potion Brewer',
    profile: ['Careful brewer who tests twice and tastes never.'],
    experience: [
      {
        role: 'Apprentice Brewer', place: 'Madame Quince', years: '2022 to 2026',
        did: ['Brewed and bottled healing potions for the village clinic.', 'Built the test bench that tells tonics from tea.'],
      },
    ],
    education: 'Foundation Year in Potions, Quince House, 2022',
    skills: 'Healing potions, testing, bottling, record keeping',
  },
  'Agatha Nettleby': {
    headline: 'Perfumer and Potion Maker',
    profile: ['Three years of scents that people describe as persuasive.'],
    experience: [
      {
        role: 'Potion Maker', place: 'Nettleby Scents', years: '2023 to 2026',
        did: ['Made love potions to order, with a refund policy.', 'Grew every ingredient in my own herbology garden.'],
      },
    ],
    education: 'Certificate in Herbology, Mossbank College, 2023',
    skills: 'Scent blending, herbology, telling customers no',
  },
  'Juniper Saltmarsh': {
    headline: 'Hospital Brewer',
    profile: ['Seven years brewing for people who need it to work the first time.'],
    experience: [
      {
        role: 'Ward Brewer', place: 'Saltmarsh Infirmary', years: '2019 to 2026',
        did: ['Prepared each healing draught fresh, by the patient and by the hour.', 'Halved wasted stock by labelling the shelves as well as the bottles.'],
      },
    ],
    education: 'BSc in Medicinal Brewing, Northfield University, 2019',
    skills: 'Healing draught, dosage, stock control',
  },
  'Dorian Vex': {
    headline: 'Invisibility Specialist',
    profile: ['Twelve years of work you have not seen.'],
    experience: [
      {
        role: 'Tonic Maker', place: 'Undisclosed', years: '2014 to 2026',
        did: ['Brewed invisibility tonic for a client list I have since lost sight of.', 'Reduced side effects from permanent to mostly evenings.'],
      },
    ],
    education: 'Self-taught, 2014',
    skills: 'Invisibility tonic, discretion, finding my own bottles by feel',
  },
  'Clementine Rook': {
    headline: 'Brewer and Caterer',
    profile: ['Six years of feeding people things they later thanked me for.'],
    experience: [
      {
        role: 'Head Caterer', place: 'Rook and Ladle', years: '2020 to 2026',
        did: ['Served soup to weddings, wakes and one duel.', 'Developed a popular line of love potion desserts.'],
      },
    ],
    education: 'Diploma in Catering, Mossbank College, 2020',
    skills: 'Soup, desserts, reading the room',
  },
  'Ambrose Kettlewell': {
    headline: 'Royal Stillroom Brewer',
    profile: ['Fourteen years of brewing for people who can have you exiled.'],
    experience: [
      {
        role: 'Senior Brewer', place: 'The Royal Stillroom', years: '2016 to 2026',
        did: ['Brewed the healing draught that cured the king of most things.', 'Kept the palace herbology garden and its more alert plants.'],
      },
      {
        role: 'Brewer', place: 'Widow Harrow', years: '2012 to 2016',
        did: ['Learned to brew, to bottle and never to ask about Mr Harrow.'],
      },
    ],
    education: 'Master Brewer, Guild of Simmerers, 2016',
    skills: 'Healing draught, invisibility tonic, herbology, mandrake care, discretion',
  },
  'Rosalind Fenwick': {
    headline: 'Clinic Brewer',
    profile: ['I brew the kind of medicine that works before you finish complaining.'],
    experience: [
      {
        role: 'Clinic Brewer', place: 'Doctor Pell', years: '2021 to 2026',
        did: ['Prepared healing potions for 40 patients a day.', 'Replaced the leech cupboard with a cabinet of labelled bottles.'],
      },
    ],
    education: 'BSc in Medicinal Brewing, Northfield University, 2021',
    skills: 'Healing potions, dosage, record keeping, calm bedside manner',
  },
  'Ulric Stein': {
    headline: 'Experimental Brewer',
    profile: ['My results are ahead of their time. Some have not come back from it.'],
    experience: [
      {
        role: 'Researcher', place: 'Castle Stein', years: '2018 to 2026',
        did: ['Developed an invisibility tonic with excellent first-day results.', 'Managed a team of interns, currently being located.'],
      },
    ],
    education: 'Home schooled, East Tower, 2018',
    skills: 'Invisibility tonic, lightning, large levers',
  },
  'Nettie Bogwater': {
    headline: 'Marsh Brewer',
    profile: ['Six years in the marsh, brewing with whatever bites.'],
    experience: [
      {
        role: 'Brewer', place: "Granny Bogwater's Kitchen", years: '2020 to 2026',
        did: ['Made healing draught from marsh herbs for the river villages.', 'Taught herbology walks. Everyone came back, a few of them taller.'],
      },
    ],
    education: 'Granny, 2020',
    skills: 'Healing draught, herbology, wading, soup for thirty',
  },
  'Philippa Dew': {
    headline: 'Junior Brewer',
    profile: ['One year in, no explosions, and quietly proud of it.'],
    experience: [
      {
        role: 'Student Brewer', place: 'Mossbank Teaching Kitchen', years: '2025 to 2026',
        did: ['Brewed a healing draught that passed on the first test.', 'Labelled every bottle in the kitchen, and the kitchen.'],
      },
    ],
    education: 'Certificate in Brewing, Mossbank College, 2025',
    skills: 'Healing draught, labels, testing, cleaning up after others',
  },

  // Wand Maker
  'Alaric Oakhanger': {
    headline: 'Master Wandwright',
    profile: ['214 wands made by hand. All but one point where they should.'],
    experience: [
      {
        role: 'Wandwright', place: 'Oakhanger Wands', years: '2012 to 2026',
        did: ['Set phoenix feather and dragon heartstring cores in oak and willow.', 'Ran the outdoor test range and its very patient hedge.'],
      },
    ],
    education: 'Seven-year apprenticeship, Hollow Tree Workshop, 2012',
    skills: 'Phoenix feather cores, dragon heartstring cores, carving, tuning',
  },
  'Isolde Fernsby': {
    headline: 'Wand Carver',
    profile: ['I carve quiet wands for quiet people.'],
    experience: [
      {
        role: 'Wand Carver', place: 'Willow Lane Studio', years: '2022 to 2026',
        did: ['Made 37 willow wands, each with a unicorn hair core.', 'Spent most mornings earning the trust of the unicorn.'],
      },
    ],
    education: 'BA in Woodcraft, Fernhollow College, 2022',
    skills: 'Willow, unicorn hair cores, fine carving, sitting very still',
  },
  'Fiora Ashgrain': {
    headline: 'Wandwright',
    profile: ['I make wands for the hand you actually use.'],
    experience: [
      {
        role: 'Senior Wandwright', place: 'Ashgrain and Vine', years: '2015 to 2026',
        did: ['Made 160 wands with phoenix feather and unicorn hair cores.', 'Started the first range for left-handed witches.'],
      },
    ],
    education: 'Diploma in Wandlore, Hollow Tree Workshop, 2015',
    skills: 'Phoenix feather cores, elder wood, fitting, careful listening',
  },
  'Saskia Birchwood': {
    headline: 'Travel Wand Specialist',
    profile: ['Small wands, big hinges.'],
    experience: [
      {
        role: 'Wand Maker', place: 'Birchwood Folding Wands', years: '2018 to 2026',
        did: ['Built 88 folding wands around a dragon heartstring core.', 'Fixed the hinge after the duel. Sent flowers.'],
      },
    ],
    education: 'BA in Woodcraft, Fernhollow College, 2018',
    skills: 'Dragon heartstring cores, hinges, glue, customer apologies',
  },
  'Leopold Splint': {
    headline: 'Joiner',
    profile: ['I have made many fine chairs, and a few of them point.'],
    experience: [
      {
        role: 'Joiner', place: 'Splint Family Furniture', years: '2010 to 2026',
        did: ['Made tables, chairs and one wardrobe with excellent snow.', 'Moved into wands when a chair leg started casting.'],
      },
    ],
    education: 'Apprenticeship in Joinery, 2010',
    skills: 'Oak, dovetails, sanding, sitting',
  },
  'Jasper Knott': {
    headline: 'Wand Maker',
    profile: ['I work with fallen wood only. Some of it fell on me.'],
    experience: [
      {
        role: 'Wand Maker', place: "Knott's Workshop", years: '2019 to 2026',
        did: ['Made 52 oak wands, each with a phoenix feather core.', 'Rebuilt the workshop around the tree instead of removing it.'],
      },
    ],
    education: 'Evening classes in Wandlore, Hollow Tree Workshop, 2019',
    skills: 'Phoenix feather cores, oak, roofing',
  },
  'Wren Hollybrook': {
    headline: 'Apprentice Wandwright',
    profile: ['Two years at the bench and still excited by sawdust.'],
    experience: [
      {
        role: 'Apprentice', place: 'Oakhanger Wands', years: '2024 to 2026',
        did: ['Finished 21 willow wands, four of them unsupervised.', 'Collected each phoenix feather by asking nicely.'],
      },
    ],
    education: 'Certificate in Wand Carving, Mossbank College, 2024',
    skills: 'Willow, phoenix feather and unicorn hair cores, sweeping',
  },

  // Dragon People Partner
  'Mirabel Stonewright': {
    headline: 'Senior People Partner, Large Creatures',
    profile: ['Ten years of difficult conversations with colleagues who breathe fire.'],
    experience: [
      {
        role: 'People Partner', place: 'Highcrag Mountain', years: '2020 to 2026',
        did: ['Settled 31 hoard disputes through mediation, with no eruptions.', 'Moved every performance review outdoors, which helped everyone.'],
      },
      {
        role: 'HR Adviser', place: 'Troll Bridge Company', years: '2016 to 2020',
        did: ['Wrote the first fair toll policy.'],
      },
    ],
    education: 'MA in Conflict Resolution, Northfield University, 2016',
    skills: 'Mediation, performance reviews, conversational Draconic, fireproof tailoring',
  },
  'Quentin Marsh': {
    headline: 'Professional Riddler',
    profile: ['I answer questions with better questions.'],
    experience: [
      {
        role: 'Resident Riddler', place: 'The Sphinx Gate', years: '2018 to 2026',
        did: ['Delayed 1,100 visitors by an average of two hours each.', 'Picked up fluent Draconic from a regular who never left.'],
      },
    ],
    education: 'BA in Ambiguity, or is it?, Mossbank College, 2018',
    skills: 'Riddles, Draconic, quick exits',
  },
  'Ysolde Varn': {
    headline: 'Mediator',
    profile: ['Calm, patient and, as of last year, officially not flammable.'],
    experience: [
      {
        role: 'Mediator', place: 'Council of Quarrels', years: '2019 to 2026',
        did: ['Led mediation between two giants who shared one hill.', 'Closed 200 cases, most of them without shouting.'],
      },
    ],
    education: 'Certificate in Mediation, Council of Quarrels, 2019',
    skills: 'Mediation, long silences, counting gold slowly',
  },
  'Beatrix Cragmoor': {
    headline: 'Head of People and Dragons',
    profile: ['Eighteen years of telling powerful creatures the truth, politely.'],
    experience: [
      {
        role: 'Head of People', place: 'Emberpeak Reserve', years: '2017 to 2026',
        did: ['Led every performance review for 40 dragons and their egos.', 'Ran mediation over one hoard, two heirs and a missing goblet.'],
      },
      {
        role: 'Keeper Liaison', place: 'Emberpeak Reserve', years: '2008 to 2017',
        did: ['Learned Draconic from hatchlings, so mine is a little informal.'],
      },
    ],
    education: 'MA in Conflict Resolution, Northfield University, 2008',
    skills: 'Mediation, performance reviews, Draconic, burn cream',
  },
  'Cedric Palewater': {
    headline: 'Office Administrator',
    profile: ['Quiet, organised and easy to overlook, which I prefer.'],
    experience: [
      {
        role: 'Administrator', place: 'Department of Small Forms', years: '2021 to 2026',
        did: ['Filed 9,000 forms without speaking to anyone.', 'Won the hide and seek trophy four years running.'],
      },
    ],
    education: 'Diploma in Administration, Mossbank College, 2021',
    skills: 'Filing, tidying, sensing footsteps',
  },
  'Valentina Moor': {
    headline: 'Creature Relations Manager',
    profile: ['I find out what everyone wants and then what they need.'],
    experience: [
      {
        role: 'Relations Manager', place: 'Griffin Post Alliance', years: '2018 to 2026',
        did: ['Held a yearly appraisal for each griffin, with snacks.', 'Settled a nesting dispute through conflict resolution and a ladder.'],
      },
    ],
    education: 'BA in Creature Studies, Fernhollow College, 2018',
    skills: 'Appraisals, conflict resolution, titles, snack planning',
  },
  'Humphrey Scales': {
    headline: 'Hoard Accountant',
    profile: ['Twenty years of counting things that glitter.'],
    experience: [
      {
        role: 'Senior Accountant', place: 'Hoard and Hoard', years: '2006 to 2026',
        did: ['Audited 70 hoards and was only sat on twice.', 'Reads and writes Draconic, mostly numbers.'],
      },
    ],
    education: 'Chartered Hoard Accountant, 2006',
    skills: 'Audits, Draconic, receipts, holding my nerve',
  },
  'Imogen Tarn': {
    headline: 'People Adviser',
    profile: ['Fair, prepared and wearing sensible boots.'],
    experience: [
      {
        role: 'People Adviser', place: 'Lakeside Serpents', years: '2020 to 2026',
        did: ['Introduced a performance review that serpents can take underwater.', 'Led mediation between the lake and the people who swim in it.'],
      },
    ],
    education: 'BA in Human and Other Resources, Northfield University, 2020',
    skills: 'Mediation, performance reviews, pay planning, swimming',
  },

  // Broomstick Mechanic
  'Osric Pennywhistle': {
    headline: 'Broom Technician',
    profile: ['Six years on the workshop floor and just above it.'],
    experience: [
      {
        role: 'Broom Technician', place: 'Gale Street Garage', years: '2020 to 2026',
        did: ['Handled broomstick repair for a fleet of 80 night couriers.', 'Retuned each lift charm twice a year and after every goose.'],
      },
    ],
    education: 'Certificate in Flight Maintenance, Gale Street, 2020',
    skills: 'Bristle replacement, lift charm tuning, naming rattles',
  },
  'Tamsin Gale': {
    headline: 'Workshop Assistant',
    profile: ['Loves brooms. Prefers them parked.'],
    experience: [
      {
        role: 'Workshop Assistant', place: 'Low Meadow Brooms', years: '2024 to 2026',
        did: ['Ran the front desk and the ground-level test lane.', 'Kept the parts shelf in order, bottom rows only.'],
      },
    ],
    education: 'Diploma in Workshop Administration, Mossbank College, 2024',
    skills: 'Parts ordering, customer care, both feet on the floor',
  },
  'Rowan Updraft': {
    headline: 'Senior Broom Mechanic',
    profile: ['If it flies, I have fixed it. If it does not, I have fixed that too.'],
    experience: [
      {
        role: 'Senior Mechanic', place: 'Highwind Racing Team', years: '2015 to 2026',
        did: ['Did overnight broomstick repair between race days for eleven seasons.', 'Tuned each lift charm to the rider, the weather and the snacks.'],
      },
    ],
    education: 'Certificate in Flight Maintenance, Gale Street, 2015',
    skills: 'Bristle replacement, lift charm tuning, race-day calm',
  },
  'Gilbert Twigg': {
    headline: 'Broom Maker',
    profile: ['I started with sweeping brooms and got ideas.'],
    experience: [
      {
        role: 'Broom Maker', place: "Twigg's Hardware", years: '2023 to 2026',
        did: ['Added levitation to a kitchen broom, then to the kitchen.', 'Handled broom repair at the counter while customers waited.'],
      },
    ],
    education: 'Night school in Practical Charms, Mossbank College, 2023',
    skills: 'Broom repair, birch, small engines, ceilings',
  },

  // Owl Postmaster
  'Florence Tawny': {
    headline: 'Owl Keeper',
    profile: ['I have been up all night with owls for nine years and I regret nothing.'],
    experience: [
      {
        role: 'Head Keeper', place: 'Moonlit Aviary', years: '2017 to 2026',
        did: ['Cared for 45 owls and knew each of them by insult.', 'Ran the parcel route to the northern islands.'],
      },
    ],
    education: 'Certificate in Falconry, Gale Street, 2017',
    skills: 'Owl care, falconry, parcel routes, thick gloves',
  },
  'Archibald Plume': {
    headline: 'Postal Clerk',
    profile: ['Thirty years in the post. The owls are new to me and I am new to them.'],
    experience: [
      {
        role: 'Senior Clerk', place: 'Central Sorting Office', years: '1996 to 2026',
        did: ['Sorted two million letters by hand and most of them correctly.', 'Found a parcel lost since 1954 and delivered it with an apology.'],
      },
    ],
    education: 'Postal Service Training School, 1996',
    skills: 'Sorting, stamps, handwriting, ducking',
  },

  // Night-Shift Necromancer
  'Lucinda Graves': {
    headline: 'Night-Shift Necromancer',
    profile: ['Fourteen years of nights. I have never been the quietest person in the room.'],
    experience: [
      {
        role: 'Crypt Supervisor', place: 'Hollowmere Crypt', years: '2016 to 2026',
        did: ['Ran the night shift for 300 residents, all of them restful by dawn.', 'Practised necromancy by appointment only.'],
      },
      {
        role: 'Overnight Porter', place: 'Saltmarsh Infirmary', years: '2012 to 2016',
        did: ['Moved patients, and twice their ghosts, between wards.'],
      },
    ],
    education: 'Diploma in Ethical Necromancy, Hollowmere, 2016',
    skills: 'Necromancy, night shifts, listening',
  },
  'Mortimer Vale': {
    headline: 'Independent Necromancer',
    profile: ['Ambitious self-starter who can also start others.'],
    experience: [
      {
        role: 'Founder', place: 'Vale Revivals', years: '2019 to 2026',
        did: ['Grew a team from nobody to thirty in one overnight session.', 'Practised necromancy to a very tight deadline.'],
      },
    ],
    education: 'Diploma in Necromancy, Hollowmere, 2019',
    skills: 'Necromancy, leadership, shovels',
  },
  'Ophelia Dusk': {
    headline: 'Night Warden',
    profile: ['I like the hours, the quiet and the company.'],
    experience: [
      {
        role: 'Night Warden', place: "St Ember's Cemetery", years: '2015 to 2026',
        did: ['Covered the night shift alone, in a manner of speaking.', 'Settled ghosts back to rest with tea and basic necromancy.'],
      },
    ],
    education: 'Certificate in Pastoral Necromancy, Hollowmere, 2015',
    skills: 'Night shifts, necromancy, tea, long conversations',
  },
  'Sybil Nightingale': {
    headline: 'Day Nurse',
    profile: ['Cheerful, careful and asleep by nine.'],
    experience: [
      {
        role: 'Ward Nurse', place: 'Saltmarsh Infirmary', years: '2014 to 2026',
        did: ['Looked after a busy ward from sunrise to late lunch.', 'Kept every patient on this side of things.'],
      },
    ],
    education: 'BSc in Nursing, Northfield University, 2014',
    skills: 'Care, early mornings, strong tea',
  },
};
