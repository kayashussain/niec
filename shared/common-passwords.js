// The passwords and words people pick first, so they are among the first that anyone guessing tries. Kept here in the code (no
// list is fetched from anywhere). A new password is refused when it is one of these, or one of these with only digits and symbols
// around it ("Password@2026", "sunshine12345"), or with the usual letter swaps ("P@ssw0rd"). Used by passwordProblem in accounts.js.
//
// Gathered from the published lists of leaked passwords (the most used ones), keyboard runs, and the words and names people in
// Nepal and in student recruitment use most. All lower case, one word each, no spaces.
'use strict';

const LIST = `
123456 password 12345678 qwerty 123456789 12345 1234 111111 1234567 dragon 123123 baseball abc123 football monkey letmein 696969
shadow master 666666 qwertyuiop 123321 mustang 1234567890 michael 654321 superman 1qaz2wsx 7777777 121212 000000 qazwsx 123qwe
killer trustno1 jordan jennifer zxcvbnm asdfgh hunter buster soccer harley batman andrew tigger sunshine iloveyou 2000 charlie
robert thomas hockey ranger daniel starwars klaster 112233 george computer michelle jessica pepper 1111 zxcvbn 555555 11111111
131313 freedom 777777 pass maggie 159753 aaaaaa ginger princess joshua cheese amanda summer love ashley nicole chelsea biteme
matthew access yankees 987654321 dallas austin thunder taylor matrix minecraft william corvette hello martin heather secret
merlin diamond 1234qwer hammer silver 222222 88888888 anthony justin test bailey q1w2e3r4t5 patrick internet scooter orange
11111 golfer cookie richard samantha bigdog guitar jackson whatever mickey chicken sparky snoopy maverick phoenix camaro peanut
morgan welcome falcon cowboy ferrari samsung andrea smokey steelers joseph mercedes dakota arsenal eagles melissa boomer booboo
spider nascar monster tigers yellow xxxxxx 123123123 gateway marina diablo bulldog qwer1234 compaq purple hardcore banana junior
hannah 123654 porsche lakers iceman money cowboys 987654 london tennis 999999 ncc1701 coffee scooby 0000 miller boston q1w2e3r4
brandon yamaha chester mother forever johnny edward 333333 oliver redsox player nikita knight fender barney midnight please
brandy chicago badboy slayer rangers charles angel flower rabbit wizard jasper enter rachel chris steven winner adidas victoria
natasha 1q2w3e4r jasmine winter prince marine fishing cocacola casper james 232323 raiders 888888 marlboro gandalf asdfasdf
crystal 87654321 12344321 golf heaven apple sexy loveme 1q2w3e 1q2w3e4r5t zaq12wsx 123abc abcd1234 abcdef abc 1qazxsw2 qwe123
password1 password12 password123 passw0rd p@ssw0rd pa55word passwd passwort motdepasse contrasena senha parola wachtwoord
admin administrator admin123 root toor user guest default changeme letmein1 welcome1 welcome123 login logon master123 super
superuser system manager office staff temp temporary sample demo testing test123 test1234 qwerty123 qwerty1 qwertyu asdf
asdfghjkl asdfghjk zxcv zxcvb zxcvbnm1 qazwsxedc qazxswedc 1qaz2wsx3edc zaq1xsw2 zaq1zaq1 1qaz1qaz qweasd qweasdzxc qwaszx
asdzxc poiuytrewq lkjhgfdsa mnbvcxz 147258369 147258 159357 147852 741852963 963852741 258456 456789 789456 789456123 123789
1234554321 12341234 123412345 1122334455 11223344 1212 121314 1313 2580 6969 7777 9999 0123456789 01234567 987654321 54321
4321 123 1234512345 12345qwert 12qwaszx 1a2b3c 1a2b3c4d a1b2c3 a1b2c3d4 aa123456 aaa111 abc12345 abcd abcde abcdefg abcdefgh
iloveu iloveyou1 iloveyou2 loveyou lovely lover loving love123 love1234 mylove ilovemyself ihateyou fuckyou fuckoff whatever1
trustme believe faith hope peace happy happiness smile sunny sunflower rainbow butterfly beautiful pretty cute sweet sweetie
sweetheart honey honeybee babygirl baby babyboy angel1 angels angelina darling dream dreamer destiny forever1 together family
friends friend bestfriend bff mother1 father mommy daddy mummy papa mama sister brother princess1 queen king kingdom lucky
lucky7 luck lucky123 money1 money123 cash rich dollar dollars bitcoin crypto success winner1 champion champ legend hero
superstar star stars starlight moon moonlight sun earth world planet galaxy universe space rocket heaven1 hell devil demon
angel123 jesus christ christian church bible god godisgood blessed blessing amen holy grace mercy prayer allah muslim islam
hindu krishna shiva ganesh ganesha hanuman rama sita lakshmi laxmi saraswati durga kali parvati vishnu brahma buddha om
omnamahshivaya jaishreeram jaimatadi harekrishna namaste namaskar dhanyabad sathi saathi maya timro mero prem premi
nepal nepali nepal123 nepalese kathmandu ktm lalitpur patan bhaktapur pokhara chitwan bharatpur biratnagar birgunj dharan
butwal hetauda janakpur nepalgunj dhangadhi itahari damak birtamod bhairahawa siddharthanagar tansen gorkha lumbini mustang
everest sagarmatha himalaya himalayas himal annapurna machhapuchhre kanchenjunga langtang bagmati koshi gandaki karnali
madhesh terai pahad mountain mountains thamel baneshwor koteshwor kalanki chabahil boudha swayambhu pashupati pashupatinath
dashain tihar holi teej losar chhath janai newari newar gurung magar tamang rai limbu sherpa tharu thakali chhetri bahun
brahmin yadav shrestha maharjan pradhan joshi sharma adhikari thapa karki khadka bhandari basnet rana shah poudel paudel
pandey pandit acharya bhattarai dahal ghimire gautam koirala neupane regmi subedi timilsina upreti aryal baral bista kc
ram shyam hari gopal krishna1 sita1 gita rita sunita anita kabita kavita sabina sarita rekha rina rojina samjhana sushma
susmita sujata sangita sapana pooja puja priya priyanka anjali asmita aashma aakriti aayush aarav abhishek ajay amit anil
anish anup arjun ashish bibek bikash bikram bijay binod bishal deepak dinesh ganesh1 gaurav hemant kiran kishor kumar manish
manoj milan nabin narayan naresh nirajan nischal niraj prabin prakash pramod prashant rabin rajan rajesh rajendra rajiv
rakesh ramesh roshan sabin sagar sachin sandeep sanjay santosh saroj shankar sudip sujan sunil suman suraj suresh sushil
umesh ujjwal yogesh bishnu laxman bharat dipak dipesh sudan rohan rohit rahul raju raj ravi ritesh rupesh sameer samir sanjeev
saurav shiva1 sudeep sumit
student students studentvisa university uni college school campus education study studies studyabroad abroad visa visa2026
ielts pte toefl duolingo oxford cambridge london1 england britain uk unitedkingdom australia sydney melbourne canada toronto
usa america newyork japan germany europe europe1 dubai qatar korea india delhi bangalore mumbai consultancy consultant
counselor counsellor recruit recruitment recruiter agent agency application applications offer offerletter cas
admission admissions interview mock scholarship tuition fees intake september january may february hello123 welcome2026
monday tuesday wednesday thursday friday saturday sunday january1 february1 march april june july august october november
december spring autumn winter1 summer1 summer2026 winter2026 newyear birthday christmas xmas
red blue green black white pink brown grey gray gold golden silver1 bluesky blackcat whitecat redrose
apple1 apples mango orange1 banana1 cherry strawberry lemon coconut pineapple chocolate cookie1 cupcake candy sugar
pizza burger momo dalbhat chiya tea coffee1 milk butter bread rice chicken1 mutton buff
dog dogs puppy kitty cat cats kitten tiger tiger1 lion lion123 eagle eagle1 falcon1 shark dolphin panda bear wolf fox
horse pony unicorn dragon1 monkey1 donkey elephant snake cobra python spider1 rabbit1 bunny turtle
football1 soccer1 cricket basketball volleyball tennis1 badminton boxing karate chess messi ronaldo neymar mbappe
barcelona realmadrid madrid manutd manchester united liverpool chelsea1 arsenal1 juventus bayern psg
virat kohli dhoni sachin1 tendulkar paras sandeep1 lamichhane
iphone android samsung1 nokia huawei xiaomi oppo vivo apple123 google facebook instagram tiktok youtube twitter whatsapp
viber gmail yahoo hotmail outlook microsoft windows linux ubuntu internet1 computer1 laptop keyboard mouse wifi network
hacker hacking hacker123 cyber matrix1 neo morpheus zion pokemon pikachu naruto goku dragonball onepiece batman1 spiderman
superman1 ironman avengers marvel starwars1 jedi yoda harrypotter hogwarts hermione gandalf1 frodo
music guitar1 piano rock rocker rockstar metal jazz dance dancer singer songs song bts blackpink taylorswift
games gamer gaming player1 playstation xbox nintendo freefire pubg fortnite valorant counterstrike dota
secret1 secret123 private hidden mypassword mypass yourpassword nopassword nothing none blank empty unknown
something anything everything somebody nobody someone
letmein123 openup opensesame open sesame access1 entry enter1 pass123 pass1234 pass12345 passpass
iloveyou123 iloveu123 loveu loveyou1 imissyou missyou forgetme
qwertz azerty qwerty12 qwerty1234 qwertyuiop1 1qwerty qwerasdf qwertasdfg asdf1234 asdfqwer zxcvasdf
q1w2e3 q1w2e3r4t5y6 1q2w3e4r5t6y 1q2w3e4r5t6y7u 123qweasd 123qweasdzxc qweqwe asdasd zxczxc 123asd 123zxc
aaaa aaaaa aaaaaaaa abcabc abc123abc 123abc123 ababab
000 0000000 00000000 1111111 111111111 1111111111 2222 22222222 3333 4444 5555 55555555 6666 66666666 7777777777
8888 9999999 99999999 101010 202020 212121 141414 151515 161616 171717 181818 191919 252525 696969696
1234567891 12345678910 123456789a 123456a 123456q 12345a a12345 a123456 a1234567 a12345678 1234a 1234abcd 12345abc
q123456 q12345 z123456 123456z 123456789q 1234567q
p@ssword p@ss pa$$word pa55w0rd passw0rd1 p4ssw0rd p455w0rd
`;

module.exports = new Set(LIST.split(/\s+/).filter(Boolean));
