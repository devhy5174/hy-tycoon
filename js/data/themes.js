/* 테마(지점) 데이터
   테마 하나 = 객체 하나. 새 업종 추가 = 객체 하나 추가.
   stackShape는 makeFood/makeSideItem에 도형 종류를 하나 더하면 된다.
   (다음 후보: 도넛 "donut", 스시 "sushiTray", 라멘 "ramenBowl") */
export var THEMES = [
  {
    id:"burger", name:"버거 가게", foodName:"버거",
    stackShape:"burger", menuPadIcon:"burger", startMoney:20,
    signTitle:"HY BURGER", signSub:"★ 맛있는 버거 가게 ★", posterText:"맛있다!", posterSlogan:"오늘도 따끈하게!", posterSub:"갓 구운 버거 한 입",
    colors:{
      sky:0x9fd8ef, floorTones:["#d99a63","#cf8f57","#e0a26a","#d2925c"],
      floorLine:"rgba(122,72,40,.45)", floorBase:0xb5774a,
      wall:0xfff1d6, wallWest:0xffe8c4, wallTrim:0xe33e2b,
      counter:0xe33e2b, accent:0xe33e2b, accent2:0xffd23e,
      tableEdge:0xe33e2b, chair:0xffb81e,
      pad:0x6b4a33, padExpand:0x7c5cbf, padTable:0xd97b2f,
      uniform:{ shirt:0x2ec4b6, apron:0x35507a, hat:0x35507a },
      cookApron:0xe33e2b, sideStation:0xffb81e, chip:"#ffd23e"
    },
    menuTiers:[
      { name:"버거",           short:"버거",       price:10 },
      { name:"감자튀김 세트",  short:"감자튀김",   price:16 },
      { name:"치즈버거",       short:"치즈버거",   price:24 },
      { name:"더블버거",       short:"더블버거",   price:36 },
      { name:"프리미엄 세트",  short:"프리미엄",   price:54 },
      { name:"트러플버거",     short:"트러플버거", price:82 },
      { name:"골드버거",       short:"골드버거",   price:124 },
      { name:"왕관버거",       short:"왕관버거",   price:186 }
    ],
    menuCosts:[80,240,550,1200,2600,5600,12000],
    unlock:null, /* 첫 가게는 기본 개방 */
    stackSpacing:0.215,
    sideItem:{ cupColor:0xe33e2b, lidColor:0xffffff, strawColor:0x4aa3df }
  },
  {
    id:"pizza", name:"피자 가게", foodName:"피자",
    stackShape:"pizzaBox", menuPadIcon:"pizza", startMoney:30,
    signTitle:"HY PIZZA", signSub:"★ 쫄깃한 피자 가게 ★", posterText:"쫄깃해!", posterSlogan:"화덕에서 바로!", posterSub:"치즈가 쭉 늘어나는 맛",
    colors:{
      sky:0xf9d9a8, floorTones:["#f2d8b8","#eecfa8","#f6e0c2","#e9c69a"],
      floorLine:"rgba(178,84,58,.4)", floorBase:0xc98a5e,
      wall:0xfff3e0, wallWest:0xffe9cc, wallTrim:0xc22e1f,
      counter:0xc22e1f, accent:0xc22e1f, accent2:0x3e9e5f,
      tableEdge:0x3e9e5f, chair:0xe33e2b,
      pad:0x8a4a3a, padExpand:0x7c5cbf, padTable:0xd97b2f,
      uniform:{ shirt:0x3e9e5f, apron:0xfff1d6, hat:0xc22e1f },
      cookApron:0xc22e1f, sideStation:0x3e9e5f, chip:"#ffb3a0"
    },
    menuTiers:[
      { name:"마르게리타",   short:"마르게리타", price:16 },
      { name:"페퍼로니",     short:"페퍼로니",   price:25 },
      { name:"콤비네이션",   short:"콤비네이션", price:38 },
      { name:"치즈폭탄",     short:"치즈폭탄",   price:57 },
      { name:"트러플 피자",  short:"트러플피자", price:86 },
      { name:"골드 피자",    short:"골드피자",   price:130 },
      { name:"왕관 피자",    short:"왕관피자",   price:195 }
    ],
    menuCosts:[120,360,820,1800,3900,8400,18000],
    unlock:{ type:"expansion", shop:"burger", value:4 },
    stackSpacing:0.165,
    sideItem:{ cupColor:0xc22e1f, lidColor:0xffffff, strawColor:0x3e9e5f }
  },
  {
    id:"donut", name:"도넛 가게", foodName:"도넛",
    stackShape:"donut", menuPadIcon:"donut", startMoney:50,
    signTitle:"HY DONUT", signSub:"★ 달콤한 도넛 가게 ★", posterText:"달콤해!", posterSlogan:"달콤한 하루", posterSub:"알록달록 프로스팅 가득",
    colors:{
      sky:0xfce7ff, floorTones:["#f5dffe","#ecdffe","#f9e4ff","#e8d4fc"],
      floorLine:"rgba(160,80,200,.3)", floorBase:0xcda8e8,
      wall:0xfff9ff, wallWest:0xfef5ff, wallTrim:0xa855f7,
      counter:0xa855f7, accent:0xa855f7, accent2:0xfde047,
      tableEdge:0xf0abfc, chair:0xa855f7,
      pad:0x7c3aed, padExpand:0x7c5cbf, padTable:0xd97b2f,
      uniform:{ shirt:0xfda4cf, apron:0xa855f7, hat:0x7c3aed },
      cookApron:0xa855f7, sideStation:0xfda4cf, chip:"#fce7ff"
    },
    menuTiers:[
      { name:"글레이즈드 도넛",   short:"글레이즈드",  price:14 },
      { name:"딸기 프로스팅",     short:"딸기도넛",    price:22 },
      { name:"초코 도넛",         short:"초코도넛",    price:33 },
      { name:"레인보우 도넛",     short:"레인보우",    price:50 },
      { name:"프리미엄 도넛",     short:"프리미엄",    price:75 },
      { name:"골드 도넛",         short:"골드도넛",    price:112 },
      { name:"왕관 도넛",         short:"왕관도넛",    price:168 }
    ],
    menuCosts:[150,450,1000,2200,4800,10000,22000],
    unlock:{ type:"expansion", shop:"pizza", value:4 },
    stackSpacing:0.185,
    sideItem:{ cupColor:0xfafafa, lidColor:0xd4a8e8, bandColor:0xa855f7, strawColor:0xfda4cf }
  },
  {
    id:"sushi", name:"스시 가게", foodName:"스시",
    stackShape:"sushiTray", menuPadIcon:"sushi", startMoney:70,
    signTitle:"HY SUSHI", signSub:"★ 신선한 스시 가게 ★", posterText:"신선해!", posterSlogan:"신선함 가득", posterSub:"오늘 잡은 듯한 한 점",
    colors:{
      sky:0xf0ede6, floorTones:["#c8a87a","#c09e6e","#d0b082","#b89060"],
      floorLine:"rgba(60,40,20,.35)", floorBase:0x9e7a4a,
      wall:0xfff8f0, wallWest:0xfff4e8, wallTrim:0x2e4a6b,
      counter:0x2e4a6b, accent:0x2e4a6b, accent2:0xc9a06a,
      tableEdge:0xc9a06a, chair:0x2e4a6b,
      pad:0x1e2b40, padExpand:0x7c5cbf, padTable:0xd97b2f,
      uniform:{ shirt:0xffffff, apron:0x2e4a6b, hat:0x1e2b40 },
      cookApron:0x2e4a6b, sideStation:0xc9a06a, chip:"#e8f0d8"
    },
    menuTiers:[
      { name:"연어 초밥",  short:"연어",   price:18 },
      { name:"참치 초밥",  short:"참치",   price:28 },
      { name:"새우 초밥",  short:"새우",   price:42 },
      { name:"장어 초밥",  short:"장어",   price:63 },
      { name:"성게 초밥",  short:"성게",   price:95 },
      { name:"골드 초밥",  short:"골드",   price:142 },
      { name:"왕관 초밥",  short:"왕관",   price:213 }
    ],
    menuCosts:[200,580,1300,2800,6000,13000,28000],
    unlock:{ type:"expansion", shop:"donut", value:4 },
    stackSpacing:0.165,
    sideItem:{ cupColor:0x2e4a3f, lidColor:0x9fd66e, bandColor:0xf5f0e0, noStraw:true }
  },
  {
    id:"ramen", name:"라멘 가게", foodName:"라멘",
    stackShape:"ramenBowl", menuPadIcon:"ramen", startMoney:90,
    signTitle:"HY RAMEN", signSub:"★ 진한 라멘 가게 ★", posterText:"진해!", posterSlogan:"깊은 국물 맛", posterSub:"호로록, 진하게 한 그릇",
    colors:{
      sky:0xf2ecd8, floorTones:["#5a4a3a","#524438","#604e40","#4e3e30"],
      floorLine:"rgba(30,20,10,.5)", floorBase:0x3e2e20,
      wall:0xfff8f0, wallWest:0xfff4e8, wallTrim:0x2e2e2e,
      counter:0x2e2e2e, accent:0x2e2e2e, accent2:0xd4a84a,
      tableEdge:0x2e2e2e, chair:0x2e2e2e,
      pad:0x1e1e1e, padExpand:0x7c5cbf, padTable:0xd97b2f,
      uniform:{ shirt:0xffffff, apron:0x2e2e2e, hat:0x1e1e1e },
      cookApron:0x2e2e2e, sideStation:0x5a4a3a, chip:"#f5e8d0"
    },
    menuTiers:[
      { name:"쇼유 라멘",   short:"쇼유",    price:22 },
      { name:"미소 라멘",   short:"미소",    price:34 },
      { name:"돈코츠",      short:"돈코츠",  price:52 },
      { name:"매운 라멘",   short:"매운라멘",price:78 },
      { name:"트러플 라멘", short:"트러플",  price:117 },
      { name:"골드 라멘",   short:"골드",    price:176 },
      { name:"왕관 라멘",   short:"왕관",    price:264 }
    ],
    menuCosts:[260,750,1700,3700,8000,17000,37000],
    unlock:{ type:"expansion", shop:"sushi", value:4 },
    stackSpacing:0.22,
    sideItem:{ cupColor:0xd6ecff, lidColor:0xffffff, bandColor:0x9fd4ff, noStraw:true }
  },
  {
    id:"dessert", name:"디저트 카페", foodName:"케이크",
    stackShape:"cakePlate", menuPadIcon:"cake", startMoney:110,
    signTitle:"HY CAFÉ", signSub:"★ 달콤한 디저트 카페 ★", posterText:"달달해!", posterSlogan:"달달한 휴식", posterSub:"케이크 한 조각의 행복",
    colors:{
      sky:0xfce7f3, floorTones:["#fce4ec","#f8d7e3","#fde8ef","#f4cedb"],
      floorLine:"rgba(200,100,120,.3)", floorBase:0xe8b4be,
      wall:0xfff9fb, wallWest:0xfff5f8, wallTrim:0xe85d75,
      counter:0xe85d75, accent:0xe85d75, accent2:0xffd23e,
      tableEdge:0xf9a8b8, chair:0xfff0f5,
      pad:0xc0497d, padExpand:0x7c5cbf, padTable:0xd97b2f,
      uniform:{ shirt:0xffffff, apron:0xf9a8b8, hat:0xe85d75 },
      cookApron:0xe85d75, sideStation:0xffeef5, chip:"#fce7f3"
    },
    menuTiers:[
      { name:"딸기 케이크",   short:"딸기",   price:26 },
      { name:"초코 케이크",   short:"초코",   price:40 },
      { name:"치즈케이크",    short:"치즈",   price:60 },
      { name:"말차 케이크",   short:"말차",   price:90 },
      { name:"무지개 케이크", short:"무지개", price:135 },
      { name:"골드 케이크",   short:"골드",   price:202 },
      { name:"왕관 케이크",   short:"왕관",   price:303 }
    ],
    menuCosts:[320,920,2100,4600,10000,21000,46000],
    unlock:{ type:"expansion", shop:"ramen", value:4 },
    stackSpacing:0.21,
    sideItem:{ cupColor:0xffffff, lidColor:0xffeef5, bandColor:0xf9a8b8, noStraw:true }
  }
];

export function themeById(id){
  for(var i=0;i<THEMES.length;i++) if(THEMES[i].id===id) return THEMES[i];
  return THEMES[0];
}

/* 메뉴 티어: 이름과 기본 단가. 마지막 티어 이후로는 공식으로 계속 오른다 */
export function menuTierInfo(theme, tier){
  var tiers=theme.menuTiers;
  if(tier < tiers.length) return tiers[tier];
  var last=tiers[tiers.length-1];
  var over = tier - (tiers.length - 1);
  return { name:last.name+" +"+over, short:last.short+"+"+over,
           price:Math.round(last.price * Math.pow(1.5, over)) };
}
