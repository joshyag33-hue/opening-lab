// Built-in starter repertoires. Each: name, color, start (moves before the file "starts"), desc, pgn (with variations + notes)
const LIBRARY = [
{
  id: 'lib-italian', name: 'Italian Game', color: 'w', start: '1. e4',
  desc: 'Solid, classical 1.e4 e5 repertoire for White built on the slow "Giuoco Pianissimo" (c3 + d3) plans. Easy to learn, rich in middlegame ideas.',
  pgn: `1. e4 e5 {Covers 1...e5. Pair with a file against the Sicilian, French and Caro-Kann.}
(1... d6 2. d4 Nf6 3. Nc3 {Fine for White: big center, quick development.})
2. Nf3 Nc6
(2... d6 {Philidor.} 3. d4 {Strike the center at once.} exd4 (3... Nf6 4. Nc3 Nbd7 5. Bc4 Be7 6. O-O {Comfortable space edge.}) 4. Nxd4 Nf6 5. Nc3 Be7 6. Bf4 O-O 7. Qd2 {Plan: O-O-O and a kingside attack, or quiet Be2/O-O.})
(2... Nf6 {Petrov.} 3. Nxe5 d6 {Never 3...Nxe4?? 4.Qe2! winning material.} 4. Nf3 Nxe4 5. d4 d5 6. Bd3 {Develop, castle, play c4 to pressure d5.})
3. Bc4 {The Italian: the bishop eyes f7.}
3... Bc5 {Main line.}
(3... Nf6 {Two Knights.} 4. d3 {Calm and solid — avoid the sharp 4.Ng5 theory.} Be7 (4... Bc5 5. c3 {Transposes to the main line.}) (4... h6 5. O-O d6 6. c3 {Same setup: c3, Re1, Nbd2, h3.}) 5. O-O O-O 6. Re1 d6 7. c3 {Plan: Nbd2–f1–g3, h3, a later d4 or a4.})
(3... Be7 {Hungarian Defense — passive.} 4. d4 {Grab the center.} d6 (4... exd4 5. Nxd4 Nf6 6. Nc3 {Easy development and a pleasant space edge.}) 5. d5 Nb8 6. Bd3 {Clear the c-pawn: c4 next with a big space advantage.})
(3... d6 4. c3 Nf6 5. d3 {Same quiet setup.})
(3... Nd4 {Trap! Do NOT play 4.Nxe5?? Qg5! hitting e5 and g2.} 4. Nxd4 exd4 5. O-O {Then c3 and d4: Black has wasted time.})
4. c3 {Prepare d4 and keep the bishop on c5 shut out.} Nf6
(4... d6 5. d3 Nf6 6. O-O O-O 7. Re1 {Same plans as the main line.})
5. d3 {Giuoco Pianissimo — keep tension, build slowly.} d6
(5... O-O 6. O-O d5 {Black breaks in the center.} 7. exd5 Nxd5 8. Re1 {Pressure on e5; Nbd2–e4 is a typical idea.})
(5... d5 6. exd5 Nxd5 7. Qb3 {Hits d5 and f7 at once — Black must be careful.})
6. O-O O-O 7. Re1 {Support e4 and prepare d4.} a6 {Makes room for ...Ba7 so the bishop can't be traded or hit by b4/d4.} 8. Bb3 {Tuck the bishop away from ...Na5 and ...d5 hits.} Ba7 9. h3 {Stops ...Bg4 / ...Ng4. Next: Nbd2–f1–g3 and a well-timed d4.}`
},
{
  id: 'lib-london', name: 'London System', color: 'w', start: '1. d4',
  desc: 'Low-theory system for White: same setup (d4, Bf4, e3, Nf3, c3, Nbd2, Bd3) against almost everything. Know the ...c5/...Qb6 ideas.',
  pgn: `1. d4 d5 {Also covers 1...Nf6 below.}
(1... Nf6 2. Bf4 {London vs 1...Nf6.} g6 (2... c5 3. e3 Qb6 4. Nc3 {Offer the b2-pawn: after 4...Qxb2? 5.Nb5! the threats of Nc7+ and Rb1 are very dangerous. Otherwise White continues Nf3, Bd3/Be2, O-O.}) (2... e6 3. e3 c5 4. c3 Nc6 5. Nd2 d5 6. Ngf3 Bd6 7. Bg3 {Standard London setup.}) 3. e3 Bg7 4. Nf3 O-O 5. Be2 d6 6. h3 {vs King's Indian setups: keep the Bf4 safe from ...Nh5; aim for O-O, c3 and a calm game.})
2. Bf4 {Develop the bishop before e3 locks it in.} Nf6
(2... c5 {The most testing reply.} 3. e3 Nc6 4. c3 Qb6 5. Qb3 {Meet ...Qb6 with Qb3. If ...c4 then Qc2 and e4 ideas.} c4 6. Qc2 {Now ...Bf5?? loses a piece to Qxf5. Plan: Nd2, Ngf3 and the e4 break.})
(2... Bf5 3. e3 e6 4. Nf3 Nf6 5. c4 {With ...Bf5, c4 hits the light squares Black weakened.})
3. e3 e6 4. Nf3 c5 5. c3 {The London triangle: c3–d4–e3.} Nc6
(5... Qb6 6. Qb3 {Again meet ...Qb6 with Qb3: trade queens or make Black commit.})
(5... Bd6 6. Bg3 {Don't allow the trade on your terms only — keep the bishop.} O-O 7. Nbd2 Nc6 8. Bd3 {Main setup.})
6. Nbd2 Bd6 7. Bg3 {Avoid ...Bxf4 exf4 structures unless you want them.} O-O 8. Bd3 {Plans: Ne5 + f4 (Stonewall-like attack), or Qe2 and e4.}`
},
{
  id: 'lib-qg', name: "Queen's Gambit", color: 'w', start: '1. d4 d5 2. c4',
  desc: "Classical 1.d4 d5 2.c4 for White. Main weapon vs the QGD is the Exchange (Carlsbad) structure with the minority attack.",
  pgn: `1. d4 d5 2. c4 {Offer the c-pawn to win the center.}
2... e6 {Queen's Gambit Declined.}
(2... c6 {Slav.} 3. Nf3 Nf6 4. Nc3 dxc4 (4... a6 5. e3 b5 6. b3 {Solid vs the Chebanenko.}) (4... e6 5. e3 {Semi-Slav — calm and safe.}) 5. a4 {Stop ...b5 holding the pawn.} Bf5 6. e3 e6 7. Bxc4 Bb4 8. O-O {Main line: White aims for Qe2 and e4.})
(2... dxc4 {Queen's Gambit Accepted.} 3. e3 {Simple: get the pawn back with the bishop.} Nf6 4. Bxc4 e6 5. Nf3 c5 6. O-O a6 7. Qe2 {Prepare Rd1 and dxc5 or e4.})
(2... Nc6 {Chigorin.} 3. Nf3 Bg4 4. cxd5 Bxf3 5. gxf3 Qxd5 6. e3 {Bishop pair and center.})
(2... e5 {Albin Countergambit.} 3. dxe5 d4 4. Nf3 Nc6 5. g3 {Then Bg2, O-O, Nbd2: the d4-pawn becomes a target. Beware ...Bb4+ and e3?? tricks.})
3. Nc3 Nf6
(3... Be7 4. Nf3 Nf6 5. Bf4 {Fine alternative to the exchange.})
4. cxd5 {Exchange Variation: clear plans.} exd5 5. Bg5 c6 6. e3 Be7
(6... Bf5 7. Qf3 {Challenge the bishop.} Bg6 8. Bxf6 Qxf6 9. Qxf6 gxf6 10. Nf3 {Black's structure is damaged.})
7. Bd3 Nbd7 8. Qc2 {Stop ...Bf5 / ...Ne4 ideas.} O-O 9. Nge2 {Flexible: f3 + e4, or O-O and the minority attack (Rb1, b4–b5).} Re8 10. O-O Nf8 11. Rab1 {Minority attack: b4–b5 to create a weak pawn on c6.}`
},
{
  id: 'lib-caro', name: 'Caro-Kann Defense', color: 'b', start: '1. e4 c6',
  desc: 'Rock-solid answer to 1.e4. Get the light-squared bishop out before ...e6, then play for good structure. Main line, Advance, Exchange/Panov and Two Knights covered.',
  pgn: `1. e4 c6 2. d4
(2. Nc3 {Two Knights.} d5 3. Nf3 Bg4 4. h3 Bxf3 5. Qxf3 e6 6. d4 Nf6 {Solid; ...Nbd7, ...Bd6/Be7, ...O-O.})
(2. c4 d5 3. exd5 cxd5 4. cxd5 Nf6 {Win the d5-pawn back with ...Nxd5.})
2... d5 3. Nc3
(3. e5 {Advance.} Bf5 4. Nf3 (4. Nc3 e6 5. g4 Bg6 6. Nge2 c5 {Hit the center at once.}) (4. h4 h5 {Stop h5 trapping ideas.}) 4... e6 5. Be2 c5 {Plan: ...c5 and ...Nc6 hitting d4.} 6. Be3 Nd7 {Then ...Ne7–c6, ...Qb6.})
(3. exd5 {Exchange.} cxd5 4. Bd3 (4. c4 {Panov.} Nf6 5. Nc3 e6 6. Nf3 Be7 {Isolated pawn positions: blockade d5, trade pieces.}) 4... Nc6 5. c3 Nf6 6. Bf4 Bg4 7. Qb3 Qd7 {Defend b7, then ...e6 and ...Bd6.})
(3. f3 {Fantasy Variation.} e6 4. Nc3 Bb4 {Pressure on e4.})
(3. Nd2 dxe4 4. Nxe4 Bf5 {Same as the main line.})
3... dxe4 4. Nxe4 Bf5 {Classical: develop the bishop with tempo.} 5. Ng3 Bg6 6. h4 h6 {Don't let h5 trap the bishop.}
(6... h5 {Also playable, but ...h6 is the main move.})
7. Nf3 Nd7 8. h5 Bh7 9. Bd3 Bxd3 10. Qxd3 e6 {Then ...Ngf6, ...Qc7, ...O-O-O or ...Be7 + ...O-O. Solid and comfortable.}`
},
{
  id: 'lib-najdorf', name: 'Sicilian Najdorf', color: 'b', start: '1. e4 c5',
  desc: 'Sharp, ambitious fighting defense. Main lines vs 6.Be3 (English Attack), 6.Bg5, 6.Be2, 6.h3 and common Anti-Sicilians.',
  pgn: `1. e4 c5 2. Nf3
(2. Nc3 {Closed Sicilian.} Nc6 3. g3 g6 4. Bg2 Bg7 5. d3 d6 {Mirror setup; ...e6/...Nge7 or ...Rb8 + ...b5.})
(2. c3 {Alapin.} Nf6 3. e5 Nd5 4. d4 cxd4 5. Nf3 Nc6 {Rapid development vs the center.})
2... d6 3. d4
(3. Bb5+ Bd7 4. Bxd7+ Qxd7 {Then ...Nc6, ...Nf6, ...e6/...g6.})
3... cxd4 4. Nxd4 Nf6 5. Nc3 a6 {The Najdorf: control b5, keep options of ...e5 or ...e6.}
6. Be3 {English Attack.}
(6. Bg5 e6 7. f4 Be7 8. Qf3 Qc7 9. O-O-O Nbd7 {Classical main line — ...b5, ...Bb7 and queenside play.})
(6. Be2 e5 7. Nb3 Be7 8. O-O O-O {Then ...Be6, ...Nbd7, ...Rc8.})
(6. h3 e5 7. Nde2 h5 {Stop g4.})
(6. Bc4 e6 7. Bb3 b5 {Blunt the bishop; ...Bb7, ...Nbd7.})
6... e5 7. Nb3 Be6 8. f3 Be7 9. Qd2 O-O 10. O-O-O Nbd7 {Opposite-side castling: race with ...b5–b4 and ...Rc8.}`
},
{
  id: 'lib-qgd', name: "Queen's Gambit Declined", color: 'b', start: '1. d4 d5',
  desc: 'Classical and very solid vs 1.d4: ...d5 + ...e6, develop, castle, free the position with ...c5 or ...e5. Includes a setup vs the London and Catalan.',
  pgn: `1. d4 d5 2. c4
(2. Bf4 {London.} c5 3. e3 Nc6 4. c3 Qb6 5. Qb3 c4 {Gain space. Then ...Nf6 and ...Bg4 or ...e6. Careful: after Qc2, ...Bf5?? loses the bishop to Qxf5.})
(2. Nf3 Nf6 3. Bf4 c5 4. e3 Nc6 5. c3 Qb6 {Hit b2 — the standard anti-London plan.})
2... e6 3. Nc3
(3. Nf3 Nf6 4. g3 {Catalan.} Be7 5. Bg2 O-O 6. O-O dxc4 {Take the pawn and hold with ...a6/...b5 or return it for development.})
3... Nf6 4. Bg5
(4. cxd5 exd5 5. Bg5 c6 6. e3 Be7 7. Bd3 Nbd7 8. Qc2 O-O {Carlsbad: ...Re8, ...Nf8 and kingside play vs White's minority attack.})
(4. Nf3 Be7 5. Bf4 O-O 6. e3 c5 {Hit the center right away.})
4... Be7 5. e3 O-O 6. Nf3 h6 7. Bh4 b6 {Tartakower: ...Bb7, ...Ne4 trades, ...c5 later.}`
},
];
