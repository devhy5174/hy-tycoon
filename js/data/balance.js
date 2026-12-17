/* 비용 계산 유틸리티
   성장률 1.75: 패드 비용이 초반 비용표를 넘으면 이 배율로 계속 오른다 */

export function roundCost(v){
  if(v < 100) return Math.round(v/5)*5;
  if(v < 1000) return Math.round(v/10)*10;
  if(v < 10000) return Math.round(v/50)*50;
  return Math.round(v/100)*100;
}

/* 초반 비용표 이후로는 성장률 공식으로 무한히 이어진다 */
export function scalingCost(baseCosts, growth){
  return function(level){
    if(level < baseCosts.length) return baseCosts[level];
    var last = baseCosts[baseCosts.length - 1];
    return roundCost(last * Math.pow(growth, level - baseCosts.length + 1));
  };
}
