import {icon} from './graphics.js';

export function landing(active){
 return `<div class="landing">
   <header class="landHead">
    <a class="landBrand" href="#welcome" aria-label="교시 첫 화면"><img src="./mark.svg" alt="">교시</a>
    <nav aria-label="서비스 메뉴"><a href="#noise">고사장 소음실</a><a href="#omr">OMR 채점</a><a href="#records">학습 기록</a></nav>
    <a class="landEnter" href="#home">연습실 열기</a>
   </header>
   <main id="content" tabindex="-1" class="landMain">
    <section class="landHero">
     <div class="landCopy">
      <h1>내 책상 위의<br>수능 연습실<span>.</span></h1>
      <p>고사장의 소리와 시간에 맞춰 풀고,<br>내 시험지를 채점해 다시 볼 문항을 찾아보세요.</p>
      <div class="landActions"><a class="landPrimary" href="#${active?'practice':'home'}">${active?'연습 이어가기':'내 연습실 열기'}</a><a class="landSecondary" href="#noise">${icon('sound',18)}소음실 체험</a></div>
     </div>
     <figure class="landPhoto"><img fetchpriority="high" src="./studio.webp" alt="연녹색 시험지 위에 놓인 짙은 초록 탁상시계와 주황색 연필" width="1360" height="1020"></figure>
    </section>
    <section class="landTools" aria-label="연습 도구">
     <a href="#practice"><span class="toolIcon">${icon('timer',23)}</span><div><h2>실전 시계</h2><p>과목별 시각에 맞춰 기록하는 문항별 랩.</p></div></a>
     <a href="#noise"><span class="toolIcon">${icon('sound',23)}</span><div><h2>고사장 소음실</h2><p>다섯 가지 소리로 조합하는 나의 시험 환경.</p></div></a>
     <a href="#omr"><span class="toolIcon">${icon('list',23)}</span><div><h2>OMR 채점</h2><p>내 시험지와 정답표로 확인하는 점수와 오답.</p></div></a>
    </section>
   </main></div>`;
}
