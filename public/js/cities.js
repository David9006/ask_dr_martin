(function () {
  'use strict';

  var ADM = window.ADM || (window.ADM = {});

  // Canonical city names for club locations and geolocation matching.
  // Keep the alias table in sync with src/api/cities.js.
  var CITY_GROUPS = [
    ['Beijing', '北京|北平|Peking'],
    ['Shanghai', '上海'],
    ['Tianjin', '天津'],
    ['Chongqing', '重庆|重慶|Chungking'],
    ['Guangzhou', '广州|廣州|Canton'],
    ['Shenzhen', '深圳'],
    ['Chengdu', '成都'],
    ['Hangzhou', '杭州'],
    ['Nanjing', '南京|Nanking'],
    ['Wuhan', '武汉|武漢'],
    ['Xi\'an', '西安|Xian'],
    ['Suzhou', '苏州|蘇州'],
    ['Zhengzhou', '郑州|鄭州'],
    ['Changsha', '长沙|長沙'],
    ['Dongguan', '东莞|東莞'],
    ['Qingdao', '青岛|青島'],
    ['Shenyang', '沈阳|瀋陽'],
    ['Ningbo', '宁波|寧波'],
    ['Kunming', '昆明'],
    ['Hefei', '合肥'],
    ['Fuzhou', '福州'],
    ['Xiamen', '厦门|廈門'],
    ['Harbin', '哈尔滨|哈爾濱'],
    ['Jinan', '济南|濟南'],
    ['Dalian', '大连|大連'],
    ['Changchun', '长春|長春'],
    ['Taiyuan', '太原'],
    ['Shijiazhuang', '石家庄|石家莊'],
    ['Nanchang', '南昌'],
    ['Guiyang', '贵阳|貴陽'],
    ['Nanning', '南宁|南寧'],
    ['Haikou', '海口'],
    ['Lanzhou', '兰州|蘭州'],
    ['Urumqi', '乌鲁木齐|烏魯木齊|Ürümqi'],
    ['Hohhot', '呼和浩特'],
    ['Lhasa', '拉萨|拉薩'],
    ['Xining', '西宁|西寧'],
    ['Yinchuan', '银川|銀川'],
    ['Wuxi', '无锡|無錫'],
    ['Wenzhou', '温州|溫州'],
    ['Foshan', '佛山'],
    ['Zhuhai', '珠海'],
    ['Huizhou', '惠州'],
    ['Zhongshan', '中山'],
    ['Jiaxing', '嘉兴|嘉興'],
    ['Jinhua', '金华|金華'],
    ['Shaoxing', '绍兴|紹興'],
    ['Nantong', '南通'],
    ['Changzhou', '常州'],
    ['Xuzhou', '徐州'],
    ['Yangzhou', '扬州|揚州'],
    ['Yantai', '烟台|煙台'],
    ['Weifang', '潍坊|濰坊'],
    ['Luoyang', '洛阳|洛陽'],
    ['Tangshan', '唐山'],
    ['Baoding', '保定'],
    ['Qinhuangdao', '秦皇岛|秦皇島'],
    ['Guilin', '桂林'],
    ['Sanya', '三亚|三亞'],
    ['Quanzhou', '泉州'],
    ['Shantou', '汕头|汕頭'],
    ['Jiangmen', '江门|江門'],
    ['Zhanjiang', '湛江'],
    ['Wuhu', '芜湖|蕪湖'],
    ['Huzhou', '湖州'],
    ['Linyi', '临沂|臨沂'],
    ['Jining', '济宁|濟寧'],
    ['Tai\'an', '泰安'],
    ['Zibo', '淄博'],
    ['Weihai', '威海'],
    ['Rizhao', '日照'],
    ['Dongying', '东营|東營'],
    ['Dezhou', '德州'],
    ['Liaocheng', '聊城'],
    ['Heze', '菏泽|菏澤'],
    ['Zaozhuang', '枣庄|棗莊'],
    ['Hong Kong', '香港|香港特别行政区|香港特別行政區|Hongkong|Hong Kong SAR'],
    ['Macau', '澳门|澳門|Macao|Macau SAR'],
    ['Taipei', '台北|臺北'],
    ['New Taipei', '新北'],
    ['Taichung', '台中|臺中'],
    ['Kaohsiung', '高雄'],
    ['Tainan', '台南|臺南'],
    ['Hsinchu', '新竹'],
    ['Taoyuan', '桃园|桃園'],
    ['Keelung', '基隆'],
    ['London', '伦敦|倫敦'],
    ['Bristol', '布里斯托|布里斯托尔|布里斯托爾'],
    ['New York', '纽约|紐約|New York City|NYC'],
    ['Los Angeles', '洛杉矶|洛杉磯'],
    ['San Francisco', '旧金山|舊金山|三藩市'],
    ['Chicago', '芝加哥'],
    ['Boston', '波士顿|波士頓'],
    ['Seattle', '西雅图|西雅圖'],
    ['Washington, D.C.', '华盛顿|華盛頓|Washington|Washington DC'],
    ['Miami', '迈阿密|邁阿密'],
    ['Houston', '休斯顿|休斯敦|休士頓'],
    ['Dallas', '达拉斯|達拉斯'],
    ['Atlanta', '亚特兰大|亞特蘭大'],
    ['Las Vegas', '拉斯维加斯|拉斯維加斯'],
    ['Denver', '丹佛'],
    ['Austin', '奥斯汀|奧斯汀'],
    ['Philadelphia', '费城|費城'],
    ['Detroit', '底特律'],
    ['Honolulu', '檀香山'],
    ['Toronto', '多伦多|多倫多'],
    ['Vancouver', '温哥华|溫哥華'],
    ['Montreal', '蒙特利尔|蒙特利爾|Montréal'],
    ['Ottawa', '渥太华|渥太華'],
    ['Calgary', '卡尔加里|卡爾加里'],
    ['Edmonton', '埃德蒙顿|埃德蒙頓'],
    ['Quebec City', '魁北克|魁北克市|Quebec'],
    ['Mexico City', '墨西哥城|Mexico'],
    ['São Paulo', '圣保罗|聖保羅|Sao Paulo'],
    ['Rio de Janeiro', '里约热内卢|里約熱內盧'],
    ['Buenos Aires', '布宜诺斯艾利斯|布宜諾斯艾利斯'],
    ['Santiago', '圣地亚哥|聖地亞哥'],
    ['Lima', '利马|利馬'],
    ['Bogotá', '波哥大|Bogota'],
    ['Paris', '巴黎'],
    ['Berlin', '柏林'],
    ['Munich', '慕尼黑|München'],
    ['Frankfurt', '法兰克福|法蘭克福'],
    ['Hamburg', '汉堡|漢堡'],
    ['Rome', '罗马|羅馬'],
    ['Milan', '米兰|米蘭|Milano'],
    ['Madrid', '马德里|馬德里'],
    ['Barcelona', '巴塞罗那|巴塞羅那'],
    ['Lisbon', '里斯本'],
    ['Amsterdam', '阿姆斯特丹'],
    ['Brussels', '布鲁塞尔|布魯塞爾'],
    ['Vienna', '维也纳|維也納'],
    ['Zurich', '苏黎世|蘇黎世|Zürich'],
    ['Geneva', '日内瓦|日內瓦'],
    ['Prague', '布拉格'],
    ['Warsaw', '华沙|華沙'],
    ['Budapest', '布达佩斯|布達佩斯'],
    ['Stockholm', '斯德哥尔摩|斯德哥爾摩'],
    ['Oslo', '奥斯陆|奧斯陸'],
    ['Copenhagen', '哥本哈根'],
    ['Helsinki', '赫尔辛基|赫爾辛基'],
    ['Dublin', '都柏林'],
    ['Edinburgh', '爱丁堡|愛丁堡'],
    ['Manchester', '曼彻斯特|曼徹斯特'],
    ['Birmingham', '伯明翰'],
    ['Glasgow', '格拉斯哥'],
    ['Moscow', '莫斯科'],
    ['Saint Petersburg', '圣彼得堡|聖彼得堡'],
    ['Istanbul', '伊斯坦布尔|伊斯坦堡'],
    ['Athens', '雅典'],
    ['Cairo', '开罗|開羅'],
    ['Dubai', '迪拜'],
    ['Abu Dhabi', '阿布扎比'],
    ['Doha', '多哈'],
    ['Riyadh', '利雅得'],
    ['Tel Aviv', '特拉维夫'],
    ['Jerusalem', '耶路撒冷'],
    ['Mumbai', '孟买|孟買'],
    ['New Delhi', '新德里|Delhi|德里'],
    ['Bengaluru', '班加罗尔|班加羅爾|Bangalore'],
    ['Chennai', '金奈|清奈'],
    ['Kolkata', '加尔各答|加爾各答'],
    ['Karachi', '卡拉奇'],
    ['Dhaka', '达卡|達卡'],
    ['Singapore', '新加坡'],
    ['Bangkok', '曼谷'],
    ['Kuala Lumpur', '吉隆坡'],
    ['Jakarta', '雅加达|雅加達'],
    ['Manila', '马尼拉|馬尼拉'],
    ['Hanoi', '河内|河內'],
    ['Ho Chi Minh City', '胡志明|胡志明市|Saigon'],
    ['Phnom Penh', '金边|金邊'],
    ['Yangon', '仰光'],
    ['Tokyo', '东京|東京'],
    ['Osaka', '大阪'],
    ['Kyoto', '京都'],
    ['Yokohama', '横滨|橫濱'],
    ['Nagoya', '名古屋'],
    ['Sapporo', '札幌'],
    ['Fukuoka', '福冈|福岡'],
    ['Seoul', '首尔|首爾'],
    ['Busan', '釜山'],
    ['Incheon', '仁川'],
    ['Sydney', '悉尼|雪梨'],
    ['Melbourne', '墨尔本|墨爾本'],
    ['Brisbane', '布里斯班'],
    ['Perth', '珀斯'],
    ['Adelaide', '阿德莱德'],
    ['Canberra', '堪培拉'],
    ['Auckland', '奥克兰|奧克蘭'],
    ['Wellington', '惠灵顿|惠靈頓'],
    ['Christchurch', '基督城'],
    ['Johannesburg', '约翰内斯堡|約翰尼斯堡'],
    ['Cape Town', '开普敦|開普敦'],
    ['Durban', '德班'],
    ['Nairobi', '内罗毕|奈洛比'],
    ['Lagos', '拉各斯'],
    ['Casablanca', '卡萨布兰卡|卡薩布蘭卡'],
    ['Tunis', '突尼斯'],
    ['Accra', '阿克拉'],
    ['Addis Ababa', '亚的斯亚贝巴']
  ];

  var SMALL_CITY_WORDS = {
    of: true, and: true, the: true, de: true, del: true, la: true, le: true,
    du: true, da: true, di: true, van: true, von: true, der: true, den: true
  };

  function foldCityText(value) {
    var text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
    try {
      text = text.normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    } catch (err) {
      /* String.normalize is unavailable in very old browsers */
    }
    return text;
  }

  function cityKey(value) {
    var text = foldCityText(value).toLowerCase();
    text = text.replace(/^city\s+of\s+/, '').replace(/^the\s+/, '');
    try {
      text = text.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    } catch (err) {
      text = text.replace(/[^a-z0-9]+/g, ' ').trim();
    }
    text = text.replace(/\s+/g, ' ').trim();
    text = text.replace(/\s+(city|municipality|sar)$/i, '');
    text = text.replace(/\s*(特别行政区|特別行政區)$/, '');
    text = text.replace(/\s*市$/, '');
    return text.replace(/\s+/g, ' ').trim();
  }

  var CITY_BY_KEY = {};
  CITY_GROUPS.forEach(function (group) {
    var canonical = group[0];
    var names = [canonical].concat(group[1] ? group[1].split('|') : []);
    names.forEach(function (name) {
      var key = cityKey(name);
      if (key) CITY_BY_KEY[key] = canonical;
    });
  });

  function titleCaseCity(text) {
    var cleaned = foldCityText(text);
    if (!cleaned) return '';
    if (/[\u3400-\u9fff]/.test(cleaned)) {
      var stripped = cleaned.replace(/\s*(特别行政区|特別行政區|市)$/, '').trim();
      return stripped.length >= 2 ? stripped : cleaned;
    }
    var wordIndex = 0;
    return cleaned.toLowerCase().replace(/[A-Za-zÀ-ÖØ-öø-ÿ]+/g, function (word) {
      var index = wordIndex++;
      var lower = word.toLowerCase();
      if (index > 0 && SMALL_CITY_WORDS[lower]) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    });
  }

  function canonicalCityName(value) {
    var cleaned = foldCityText(value);
    if (!cleaned) return '';
    var key = cityKey(cleaned);
    if (key && CITY_BY_KEY[key]) return CITY_BY_KEY[key];
    var parts = cleaned.split(/[,，]/);
    if (parts.length > 1) {
      var head = parts[0].trim();
      var headKey = cityKey(head);
      if (headKey && CITY_BY_KEY[headKey]) return CITY_BY_KEY[headKey];
      if (head) return titleCaseCity(head);
    }
    return titleCaseCity(cleaned);
  }

  ADM.cityKey = cityKey;
  ADM.canonicalCityName = canonicalCityName;
})();
