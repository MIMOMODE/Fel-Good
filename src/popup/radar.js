function radarGames(feed){
 return feed.filter(x=>x?.type==='Game'&&x.status==='Active'&&isFullGame(x.title)
  &&!/\b(steam|epic games|gog|indiegala|prime gaming|keys?|subscription)\b/i.test(x.platforms+' '+x.title)
  &&(!x.end_date||x.end_date==='N/A'||Date.parse(x.end_date.replace(' ','T')+'Z')>Date.now())
  &&/^https:\/\/www\.gamerpower\.com\/[a-z0-9_-]+$/i.test(x.gamerpower_url));
}
