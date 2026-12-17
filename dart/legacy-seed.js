/* Statistiken aus der alten Darts-App (X01, „Die ganze Zeit“), abgetippt aus Screenshots.
   Es sind nur Summen pro Spieler, keine einzelnen Würfe, deshalb gibt es dazu keine Heatmap.
   Felder: games/wins = Spiele/Siege, legs/legsWon, darts = „Pfeile Ø“, dbl/tri = Double-/Triple-Quote in %,
   avg = Average Ø, first9 = Erste-9 Ø, max = höchste Aufnahme, c60/c100/c140/c180 = Aufnahmen ab 60/100/140/180,
   maxCo = höchster Checkout, minDarts = wenigste Darts, coPct = Checkout-Quote in %.
   Bei Arthur und Jonah war die Average-Zeile im Screenshot oben/unten angeschnitten; dort sind die
   Werte avg, first9 und max nur mit Vorbehalt abgelesen. */
(function (root) {
  'use strict';
  var seed = [
    { name: 'Zoe',    games: 1,  wins: 0,  legs: 1,  legsWon: 0,  darts: 26.00, dbl: 0.00, tri: 3.85, avg: 29.40, first9: 35.33, max: 67,  c60: 1,  c100: 0, c140: 0, c180: 0, maxCo: 0,  minDarts: 0,  coPct: 0.00 },
    { name: 'Ilja',   games: 4,  wins: 1,  legs: 5,  legsWon: 2,  darts: 50.75, dbl: 4.43, tri: 7.39, avg: 26.87, first9: 35.88, max: 99,  c60: 6,  c100: 0, c140: 0, c180: 0, maxCo: 6,  minDarts: 43, coPct: 3.39 },
    { name: 'Levi',   games: 1,  wins: 0,  legs: 1,  legsWon: 0,  darts: 25.00, dbl: 4.00, tri: 4.00, avg: 31.11, first9: 38.67, max: 63,  c60: 1,  c100: 0, c140: 0, c180: 0, maxCo: 0,  minDarts: 0,  coPct: 0.00 },
    { name: 'Felix',  games: 1,  wins: 0,  legs: 1,  legsWon: 0,  darts: 59.00, dbl: 1.69, tri: 6.78, avg: 22.68, first9: 40.67, max: 68,  c60: 1,  c100: 0, c140: 0, c180: 0, maxCo: 0,  minDarts: 0,  coPct: 0.00 },
    { name: 'Birgit', games: 7,  wins: 3,  legs: 8,  legsWon: 3,  darts: 40.00, dbl: 3.93, tri: 6.79, avg: 27.97, first9: 31.17, max: 83,  c60: 4,  c100: 0, c140: 0, c180: 0, maxCo: 22, minDarts: 25, coPct: 8.82 },
    { name: 'Arthur', games: 18, wins: 11, legs: 22, legsWon: 13, darts: 45.28, dbl: 6.01, tri: 6.99, avg: 29.64, first9: 37.58, max: 114, c60: 30, c100: 2, c140: 0, c180: 0, maxCo: 44, minDarts: 25, coPct: 8.90 },
    { name: 'Jonah',  games: 1,  wins: 0,  legs: 1,  legsWon: 1,  darts: 57.00, dbl: 3.51, tri: 5.26, avg: 23.12, first9: 23.67, max: 63,  c60: 1,  c100: 0, c140: 0, c180: 0, maxCo: 11, minDarts: 57, coPct: 50.00 },
    { name: 'Sasha',  games: 1,  wins: 1,  legs: 2,  legsWon: 2,  darts: 61.00, dbl: 6.56, tri: 4.92, avg: 29.13, first9: 30.50, max: 48,  c60: 0,  c100: 0, c140: 0, c180: 0, maxCo: 24, minDarts: 29, coPct: 22.22 },
    { name: 'Renate', games: 5,  wins: 2,  legs: 5,  legsWon: 2,  darts: 32.20, dbl: 4.35, tri: 4.97, avg: 26.72, first9: 39.33, max: 80,  c60: 6,  c100: 0, c140: 0, c180: 0, maxCo: 21, minDarts: 31, coPct: 9.09 }
  ];
  if (typeof module !== 'undefined' && module.exports) module.exports = seed;
  else root.DartLegacySeed = seed;
})(typeof self !== 'undefined' ? self : this);
