/* 問卷設定。改完存檔、推上 GitHub 就生效。91 優惠券不在這裡，填在試算表的「設定」分頁。 */
window.DK_SURVEY_CONFIG = {
  // Apps Script「網頁應用程式」網址（結尾是 /exec）。留空＝預覽模式：可以填、看得到範例券，但不會存資料。
  endpoint: "",
  // 襪子尺寸。增減尺寸時，gas/Code.gs 的 SIZES 也要一起改。
  sockSizes: ["25", "27"],
  // 感謝頁的空氣鞋介紹頁
  airShoesUrl: "https://www.dk-shoes.com.tw/page/AirShoes",
  // 感謝頁的空氣鞋影片（YouTube 網址）。留空就不顯示。
  videoUrl: ""
};
