// Zero-dependency interactive Chess Puzzle mode (Chess.com API queue + offline fallback).
// Full legal move generator + SAN/PGN resolver + crisp inline SVG Staunton pieces.
(function () {
  // Crisp, clean Staunton-inspired SVG glyphs (white = #fff with dark stroke, black = #1e293b with light trim)
  const PIECE_SVG = {
    K: '<svg viewBox="0 0 45 45"><g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M22.5 11.63V6M20 8h5" stroke="currentColor"/><path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" fill="var(--p-fill)" stroke="currentColor"/><path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" fill="var(--p-fill)" stroke="currentColor"/><path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0M11.5 37c5.5-3 15.5-3 21 0" stroke="var(--p-detail)"/></g></svg>',
    Q: '<svg viewBox="0 0 45 45"><g fill="var(--p-fill)" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="12" r="2.6"/><circle cx="14" cy="9" r="2.6"/><circle cx="22.5" cy="8" r="2.6"/><circle cx="31" cy="9" r="2.6"/><circle cx="39" cy="12" r="2.6"/><path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z"/><path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"/><path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none" stroke="var(--p-detail)"/></g></svg>',
    R: '<svg viewBox="0 0 45 45"><g fill="var(--p-fill)" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5"/><path d="M34 14l-3 3H14l-3-3"/><path d="M31 17v12.5H14V17"/><path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/><path d="M11 14h23" fill="none" stroke="var(--p-detail)"/></g></svg>',
    B: '<svg viewBox="0 0 45 45"><g fill="var(--p-fill)" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"/><path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/><circle cx="22.5" cy="8" r="2.5"/><path d="M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5" fill="none" stroke="var(--p-detail)"/></g></svg>',
    N: '<svg viewBox="0 0 45 45"><g fill="var(--p-fill)" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21"/><path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3"/><circle cx="15" cy="15.5" r="1.2" fill="var(--p-detail)" stroke="none"/></g></svg>',
    P: '<svg viewBox="0 0 45 45"><path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" fill="var(--p-fill)" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  };

  // Instant built-in tactical puzzles (used only while first Chess.com fetch warms up or offline)
  const FALLBACK_PUZZLES = [
    {
      title: 'Back Rank Mate',
      fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
      pgn: '1. Rd8#',
      source: 'Built-in',
    },
    {
      title: 'Smothered Mate',
      fen: '6rk/5Npp/8/8/8/8/5PPP/6K1 w - - 0 1',
      pgn: '1. Nh6#',
      source: 'Built-in',
    },
    {
      title: 'Royal Fork',
      fen: '4k3/8/3q4/8/4N3/8/8/4K3 w - - 0 1',
      pgn: '1. Nxd6+',
      source: 'Built-in',
    },
    {
      title: 'Arabian Mate',
      fen: '7k/5N2/8/8/8/8/6R1/6K1 w - - 0 1',
      pgn: '1. Rg8#',
      source: 'Built-in',
    },
    {
      title: 'Queen Sacrifice Mate',
      fen: 'r4rk1/ppp2ppp/8/8/8/5Q2/PPP2PPP/3R2K1 w - - 0 1',
      pgn: '1. Qxf7+ Rxf7 2. Rd8+ Rf8 3. Rxf8#',
      source: 'Built-in',
    },
    {
      title: 'Anastasia’s Mate',
      fen: '5r1k/4N1pp/8/8/8/8/5PPP/4R1K1 w - - 0 1',
      pgn: '1. Ng6+ hxg6 2. Re3 Rf5 3. Rh3+ Rh5 4. Rxh5+ gxh5',
      source: 'Built-in',
    },
    {
      title: 'Boden’s Mate',
      fen: '2kr4/ppp5/2n5/8/8/8/PPP2B2/2K2B2 w - - 0 1',
      pgn: '1. Ba6#',
      source: 'Built-in',
    },
    {
      title: 'Mate in 2',
      fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
      pgn: '1. Qxf7#',
      source: 'Built-in',
    },
    {
      title: 'Black Back Rank',
      fen: '3r2k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1',
      pgn: '1... Rd1#',
      source: 'Built-in',
    },
    {
      title: 'Rook & Queen Mate',
      fen: '6k1/5ppp/8/8/8/6Q1/5PPP/4R1K1 w - - 0 1',
      pgn: '1. Re8#',
      source: 'Built-in',
    },
  ];

  // -------------------------------------------------------------------------
  // Lightweight Full Chess Position + Legal Move Generator + SAN Parser
  // -------------------------------------------------------------------------
  class ChessPos {
    constructor(fen) {
      this.board = Array.from({ length: 8 }, () => Array(8).fill(null));
      this.turn = 'w';
      this.castling = '';
      this.ep = null; // [r, c] or null
      if (fen) this.loadFEN(fen);
    }

    clone() {
      const p = new ChessPos();
      p.board = this.board.map((row) => row.slice());
      p.turn = this.turn;
      p.castling = this.castling;
      p.ep = this.ep ? [this.ep[0], this.ep[1]] : null;
      return p;
    }

    loadFEN(fen) {
      const parts = fen.trim().split(/\s+/);
      const rows = parts[0].split('/');
      for (let r = 0; r < 8; r++) {
        let c = 0;
        for (const ch of rows[r]) {
          if (ch >= '1' && ch <= '8') {
            for (let k = 0; k < Number(ch); k++) this.board[r][c++] = null;
          } else {
            this.board[r][c++] = ch;
          }
        }
      }
      this.turn = parts[1] === 'b' ? 'b' : 'w';
      this.castling = parts[2] && parts[2] !== '-' ? parts[2] : '';
      if (parts[3] && parts[3] !== '-' && parts[3].length === 2) {
        const fc = parts[3].charCodeAt(0) - 97;
        const fr = 8 - Number(parts[3][1]);
        this.ep = [fr, fc];
      } else {
        this.ep = null;
      }
    }

    static colorOf(piece) {
      if (!piece) return null;
      return piece === piece.toUpperCase() ? 'w' : 'b';
    }

    static typeOf(piece) {
      return piece ? piece.toUpperCase() : null;
    }

    inBounds(r, c) {
      return r >= 0 && r < 8 && c >= 0 && c < 8;
    }

    findKing(color) {
      const target = color === 'w' ? 'K' : 'k';
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          if (this.board[r][c] === target) return [r, c];
        }
      }
      return null;
    }

    isSquareAttacked(tr, tc, byColor) {
      // Pawns
      const pawnDir = byColor === 'w' ? 1 : -1;
      const pawnPiece = byColor === 'w' ? 'P' : 'p';
      for (const dc of [-1, 1]) {
        const pr = tr + pawnDir;
        const pc = tc + dc;
        if (this.inBounds(pr, pc) && this.board[pr][pc] === pawnPiece) return true;
      }
      // Knights
      const knightPiece = byColor === 'w' ? 'N' : 'n';
      for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
        const r = tr + dr, c = tc + dc;
        if (this.inBounds(r, c) && this.board[r][c] === knightPiece) return true;
      }
      // King
      const kingPiece = byColor === 'w' ? 'K' : 'k';
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const r = tr + dr, c = tc + dc;
          if (this.inBounds(r, c) && this.board[r][c] === kingPiece) return true;
        }
      }
      // Rooks / Queens (orthogonal)
      const rPiece = byColor === 'w' ? 'R' : 'r';
      const qPiece = byColor === 'w' ? 'Q' : 'q';
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        let r = tr + dr, c = tc + dc;
        while (this.inBounds(r, c)) {
          const p = this.board[r][c];
          if (p) {
            if (p === rPiece || p === qPiece) return true;
            break;
          }
          r += dr; c += dc;
        }
      }
      // Bishops / Queens (diagonal)
      const bPiece = byColor === 'w' ? 'B' : 'b';
      for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        let r = tr + dr, c = tc + dc;
        while (this.inBounds(r, c)) {
          const p = this.board[r][c];
          if (p) {
            if (p === bPiece || p === qPiece) return true;
            break;
          }
          r += dr; c += dc;
        }
      }
      return false;
    }

    inCheck(color) {
      const k = this.findKing(color);
      if (!k) return false;
      return this.isSquareAttacked(k[0], k[1], color === 'w' ? 'b' : 'w');
    }

    applyMove(m) {
      const next = this.clone();
      const [fr, fc] = m.from;
      const [tr, tc] = m.to;
      const piece = next.board[fr][fc];
      const type = ChessPos.typeOf(piece);
      const color = ChessPos.colorOf(piece);

      next.board[fr][fc] = null;

      // En passant capture
      if (type === 'P' && next.ep && tr === next.ep[0] && tc === next.ep[1] && fc !== tc && !next.board[tr][tc]) {
        next.board[fr][tc] = null;
      }

      // Castling rook move
      if (type === 'K' && Math.abs(tc - fc) === 2) {
        if (tc === 6) {
          next.board[fr][5] = next.board[fr][7];
          next.board[fr][7] = null;
        } else if (tc === 2) {
          next.board[fr][3] = next.board[fr][0];
          next.board[fr][0] = null;
        }
      }

      // Promotion
      if (type === 'P' && (tr === 0 || tr === 7)) {
        const promoType = (m.promo || 'Q').toUpperCase();
        next.board[tr][tc] = color === 'w' ? promoType : promoType.toLowerCase();
      } else {
        next.board[tr][tc] = piece;
      }

      // Update en passant square
      if (type === 'P' && Math.abs(tr - fr) === 2) {
        next.ep = [(fr + tr) / 2, fc];
      } else {
        next.ep = null;
      }

      // Update castling rights
      let c = next.castling;
      if (type === 'K') {
        c = color === 'w' ? c.replace(/[KQ]/g, '') : c.replace(/[kq]/g, '');
      }
      if ((fr === 7 && fc === 7) || (tr === 7 && tc === 7)) c = c.replace('K', '');
      if ((fr === 7 && fc === 0) || (tr === 7 && tc === 0)) c = c.replace('Q', '');
      if ((fr === 0 && fc === 7) || (tr === 0 && tc === 7)) c = c.replace('k', '');
      if ((fr === 0 && fc === 0) || (tr === 0 && tc === 0)) c = c.replace('q', '');
      next.castling = c;

      next.turn = color === 'w' ? 'b' : 'w';
      return next;
    }

    legalMoves() {
      const moves = [];
      const color = this.turn;
      const opp = color === 'w' ? 'b' : 'w';

      const push = (fr, fc, tr, tc, promo = null) => {
        const m = { from: [fr, fc], to: [tr, tc], promo };
        const after = this.applyMove(m);
        if (!after.inCheck(color)) moves.push(m);
      };

      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const piece = this.board[r][c];
          if (!piece || ChessPos.colorOf(piece) !== color) continue;
          const type = ChessPos.typeOf(piece);

          if (type === 'P') {
            const dir = color === 'w' ? -1 : 1;
            const startRow = color === 'w' ? 6 : 1;
            const promoRow = color === 'w' ? 0 : 7;
            const addPawn = (tr, tc) => {
              if (tr === promoRow) {
                for (const pr of ['Q', 'R', 'B', 'N']) push(r, c, tr, tc, pr);
              } else {
                push(r, c, tr, tc, null);
              }
            };
            // Forward 1 & 2
            if (this.inBounds(r + dir, c) && !this.board[r + dir][c]) {
              addPawn(r + dir, c);
              if (r === startRow && !this.board[r + 2 * dir][c]) {
                push(r, c, r + 2 * dir, c, null);
              }
            }
            // Captures & en passant
            for (const dc of [-1, 1]) {
              const tr = r + dir, tc = c + dc;
              if (!this.inBounds(tr, tc)) continue;
              const target = this.board[tr][tc];
              if (target && ChessPos.colorOf(target) === opp) {
                addPawn(tr, tc);
              } else if (this.ep && this.ep[0] === tr && this.ep[1] === tc) {
                push(r, c, tr, tc, null);
              }
            }
          } else if (type === 'N') {
            for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
              const tr = r + dr, tc = c + dc;
              if (!this.inBounds(tr, tc)) continue;
              if (ChessPos.colorOf(this.board[tr][tc]) !== color) push(r, c, tr, tc);
            }
          } else if (type === 'B' || type === 'R' || type === 'Q') {
            const dirs = [];
            if (type === 'B' || type === 'Q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
            if (type === 'R' || type === 'Q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
            for (const [dr, dc] of dirs) {
              let tr = r + dr, tc = c + dc;
              while (this.inBounds(tr, tc)) {
                const target = this.board[tr][tc];
                if (!target) {
                  push(r, c, tr, tc);
                } else {
                  if (ChessPos.colorOf(target) === opp) push(r, c, tr, tc);
                  break;
                }
                tr += dr; tc += dc;
              }
            }
          } else if (type === 'K') {
            for (let dr = -1; dr <= 1; dr++) {
              for (let dc = -1; dc <= 1; dc++) {
                if (!dr && !dc) continue;
                const tr = r + dr, tc = c + dc;
                if (!this.inBounds(tr, tc)) continue;
                if (ChessPos.colorOf(this.board[tr][tc]) !== color) push(r, c, tr, tc);
              }
            }
            // Castling
            const homeRow = color === 'w' ? 7 : 0;
            if (r === homeRow && c === 4 && !this.inCheck(color)) {
              const kRight = color === 'w' ? 'K' : 'k';
              const qRight = color === 'w' ? 'Q' : 'q';
              if (this.castling.includes(kRight) && !this.board[homeRow][5] && !this.board[homeRow][6]) {
                if (!this.isSquareAttacked(homeRow, 5, opp) && !this.isSquareAttacked(homeRow, 6, opp)) {
                  push(homeRow, 4, homeRow, 6);
                }
              }
              if (this.castling.includes(qRight) && !this.board[homeRow][1] && !this.board[homeRow][2] && !this.board[homeRow][3]) {
                if (!this.isSquareAttacked(homeRow, 3, opp) && !this.isSquareAttacked(homeRow, 2, opp)) {
                  push(homeRow, 4, homeRow, 2);
                }
              }
            }
          }
        }
      }
      return moves;
    }

    isCheckmate() {
      return this.inCheck(this.turn) && this.legalMoves().length === 0;
    }

    resolveSAN(rawSan) {
      let s = rawSan.trim().replace(/[+#!?]+$/g, '');
      const legal = this.legalMoves();

      if (s === 'O-O' || s === '0-0') {
        const homeRow = this.turn === 'w' ? 7 : 0;
        return legal.find((m) => m.from[0] === homeRow && m.from[1] === 4 && m.to[1] === 6) || null;
      }
      if (s === 'O-O-O' || s === '0-0-0') {
        const homeRow = this.turn === 'w' ? 7 : 0;
        return legal.find((m) => m.from[0] === homeRow && m.from[1] === 4 && m.to[1] === 2) || null;
      }

      let promo = null;
      const promoMatch = s.match(/=([QRBN])$/i);
      if (promoMatch) {
        promo = promoMatch[1].toUpperCase();
        s = s.slice(0, -2);
      }

      let pieceType = 'P';
      if (s[0] >= 'A' && s[0] <= 'Z' && 'KQRBN'.includes(s[0])) {
        pieceType = s[0];
        s = s.slice(1);
      }

      s = s.replace('x', '');
      if (s.length < 2) return null;
      const destStr = s.slice(-2);
      const disambig = s.slice(0, -2);
      const tc = destStr.charCodeAt(0) - 97;
      const tr = 8 - Number(destStr[1]);
      if (!this.inBounds(tr, tc)) return null;

      let fromFile = null;
      let fromRank = null;
      for (const ch of disambig) {
        if (ch >= 'a' && ch <= 'h') fromFile = ch.charCodeAt(0) - 97;
        else if (ch >= '1' && ch <= '8') fromRank = 8 - Number(ch);
      }

      return (
        legal.find((m) => {
          const p = this.board[m.from[0]][m.from[1]];
          if (ChessPos.typeOf(p) !== pieceType) return false;
          if (m.to[0] !== tr || m.to[1] !== tc) return false;
          if (fromFile !== null && m.from[1] !== fromFile) return false;
          if (fromRank !== null && m.from[0] !== fromRank) return false;
          if (promo && m.promo !== promo) return false;
          if (!promo && m.promo && m.promo !== 'Q') return false;
          return true;
        }) || null
      );
    }
  }

  function extractPgnMoves(pgn) {
    if (!pgn) return [];
    // Strip PGN header tags
    let body = pgn.replace(/\[[^\]]*\]/g, ' ');
    // Strip {comments}
    body = body.replace(/\{[^}]*\}/g, ' ');
    // Strip nested (variations)
    let prev;
    do {
      prev = body;
      body = body.replace(/\([^()]*\)/g, ' ');
    } while (body !== prev);
    // Strip NAGs ($1, $2), move numbers (1., 1...), result tokens
    body = body.replace(/\$\d+/g, ' ');
    body = body.replace(/\d+\.+/g, ' ');
    body = body.replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, ' ');
    return body
      .trim()
      .split(/\s+/)
      .filter((tok) => tok.length >= 2);
  }

  function parsePuzzle(raw) {
    if (!raw || !raw.fen || !raw.pgn) return null;
    const sanList = extractPgnMoves(raw.pgn);
    if (sanList.length === 0) return null;
    const pos = new ChessPos(raw.fen);
    const moves = [];
    let cur = pos;
    for (const san of sanList) {
      const m = cur.resolveSAN(san);
      if (!m) break;
      moves.push({ ...m, san });
      cur = cur.applyMove(m);
    }
    if (moves.length === 0) return null;
    return {
      title: raw.title || 'Tactical Puzzle',
      url: raw.url || '',
      source: raw.source || (raw.url && raw.url.includes('chess.com') ? 'Chess.com' : 'Built-in'),
      fen: raw.fen,
      playerColor: pos.turn,
      moves,
    };
  }

  function createChessAudio(getSoundEnabled) {
    let ctx = null;
    function ensure() {
      if (!getSoundEnabled()) return null;
      try {
        if (!ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (AC) ctx = new AC();
        }
        if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
        return ctx;
      } catch {
        return null;
      }
    }
    return {
      clack(capture = false) {
        const c = ensure();
        if (!c) return;
        try {
          const now = c.currentTime;
          const osc = c.createOscillator();
          const gain = c.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(capture ? 290 : 210, now);
          osc.frequency.exponentialRampToValueAtTime(75, now + 0.05);
          gain.gain.setValueAtTime(capture ? 0.1 : 0.075, now);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
          osc.connect(gain);
          gain.connect(c.destination);
          osc.start(now);
          osc.stop(now + 0.06);
        } catch {}
      },
      wrong() {
        const c = ensure();
        if (!c) return;
        try {
          const now = c.currentTime;
          const osc = c.createOscillator();
          const gain = c.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(165, now);
          gain.gain.setValueAtTime(0.04, now);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
          osc.connect(gain);
          gain.connect(c.destination);
          osc.start(now);
          osc.stop(now + 0.15);
        } catch {}
      },
      solved() {
        const c = ensure();
        if (!c) return;
        const notes = [523.25, 659.25, 783.99];
        notes.forEach((freq, idx) => {
          try {
            const now = c.currentTime + idx * 0.07;
            const osc = c.createOscillator();
            const gain = c.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, now);
            gain.gain.setValueAtTime(0.055, now);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
            osc.connect(gain);
            gain.connect(c.destination);
            osc.start(now);
            osc.stop(now + 0.15);
          } catch {}
        });
      },
    };
  }

  // -------------------------------------------------------------------------
  // Interactive Chess Mode UI
  // -------------------------------------------------------------------------
  class ChessMode {
    constructor(root, getSoundEnabled, postNative) {
      this.root = root;
      this.audio = createChessAudio(getSoundEnabled);
      this.postNative = postNative;
      this.active = false;
      this.frozen = false;

      this.queue = [];
      this.fallbackIdx = 0;
      this.solvedCount = 0;
      this.puzzle = null;
      this.pos = null;
      this.moveIdx = 0;
      this.selected = null; // [r, c]
      this.lastMove = null; // { from, to }
      this.hintLevel = 0;
      this.busy = false;
      this.solvedState = false;
      this.nextTimer = null;

      this.root.innerHTML = `
        <div class="ch-wrap">
          <div class="ch-board-shell">
            <div class="ch-board" id="ch-board"></div>
          </div>
          <div class="ch-side">
            <div class="ch-top">
              <div class="ch-turn" id="ch-turn"><span class="ch-swatch"></span><span id="ch-turn-txt">White to move</span></div>
              <div class="ch-title" id="ch-title">Loading puzzle…</div>
              <div class="ch-sub" id="ch-sub"></div>
            </div>
            <div class="ch-feedback" id="ch-feedback"></div>
            <div class="ch-bottom">
              <div class="ch-stats">
                <span id="ch-streak">Solved 0</span>
                <span id="ch-source" class="ch-source">Chess.com</span>
              </div>
              <div class="ch-actions">
                <button class="mm-btn ch-act" id="ch-hint" title="Highlight piece / destination (H)">💡 Hint</button>
                <button class="mm-btn ch-act" id="ch-next" title="Next puzzle (N)">Next ⏭</button>
              </div>
            </div>
          </div>
        </div>
      `;

      this.boardEl = this.root.querySelector('#ch-board');
      this.turnEl = this.root.querySelector('#ch-turn');
      this.turnTxt = this.root.querySelector('#ch-turn-txt');
      this.titleEl = this.root.querySelector('#ch-title');
      this.subEl = this.root.querySelector('#ch-sub');
      this.feedbackEl = this.root.querySelector('#ch-feedback');
      this.streakEl = this.root.querySelector('#ch-streak');
      this.sourceEl = this.root.querySelector('#ch-source');
      this.hintBtn = this.root.querySelector('#ch-hint');
      this.nextBtn = this.root.querySelector('#ch-next');

      this.hintBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.hintBtn.blur();
        this.triggerHint();
      });
      this.nextBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.nextBtn.blur();
        this.loadNextPuzzle();
      });

      this.loadNextPuzzle();
    }

    // Called by Swift when a live Chess.com puzzle is delivered from the background prefetcher
    enqueuePuzzles(rawList) {
      if (!Array.isArray(rawList)) return;
      let added = false;
      for (const raw of rawList) {
        const parsed = parsePuzzle(raw);
        if (!parsed) continue;
        if (this.puzzle && this.puzzle.fen === parsed.fen) continue;
        if (this.queue.some((q) => q.fen === parsed.fen)) continue;
        this.queue.push(parsed);
        added = true;
      }
      // If we were showing a built-in fallback and haven't started moving yet, swap in a live Chess.com puzzle!
      if (added && this.puzzle && this.puzzle.source === 'Built-in' && this.moveIdx === 0 && !this.solvedState) {
        this.loadNextPuzzle();
      }
    }

    loadNextPuzzle() {
      if (this.nextTimer) {
        clearTimeout(this.nextTimer);
        this.nextTimer = null;
      }
      this.busy = false;
      this.solvedState = false;
      this.selected = null;
      this.lastMove = null;
      this.hintLevel = 0;
      this.feedbackEl.textContent = '';
      this.feedbackEl.className = 'ch-feedback';

      let next = null;
      if (this.queue.length > 0) {
        next = this.queue.shift();
        if (this.postNative) this.postNative({ type: 'consumeChessPuzzle', url: next.url || '', fen: next.fen });
      } else {
        // Fallback pack while Chess.com queue warms up
        const raw = FALLBACK_PUZZLES[this.fallbackIdx % FALLBACK_PUZZLES.length];
        this.fallbackIdx += 1;
        next = parsePuzzle(raw);
        if (this.postNative) this.postNative({ type: 'requestChessPuzzles' });
      }

      if (!next) return;
      this.puzzle = next;
      this.pos = new ChessPos(next.fen);
      this.moveIdx = 0;
      this.updateSideInfo();
      this.renderBoard();
    }

    updateSideInfo() {
      if (!this.puzzle) return;
      const isWhite = this.puzzle.playerColor === 'w';
      this.turnEl.className = `ch-turn ${isWhite ? 'white' : 'black'}`;
      this.turnTxt.textContent = isWhite ? 'White to move' : 'Black to move';
      this.titleEl.textContent = this.puzzle.title;
      const playerMovesTotal = Math.ceil(this.puzzle.moves.length / 2);
      const playerMoveCur = Math.min(playerMovesTotal, Math.floor(this.moveIdx / 2) + 1);
      this.subEl.textContent =
        playerMovesTotal === 1 ? '1-move tactic' : `Move ${playerMoveCur} of ${playerMovesTotal}`;
      this.streakEl.textContent = `Solved ${this.solvedCount}`;
      this.sourceEl.textContent = this.puzzle.source;
    }

    renderBoard() {
      if (!this.pos || !this.puzzle) return;
      const flipped = this.puzzle.playerColor === 'b';
      const legalFromSelected = this.selected
        ? this.pos.legalMoves().filter((m) => m.from[0] === this.selected[0] && m.from[1] === this.selected[1])
        : [];
      const expected = !this.solvedState && this.puzzle.moves[this.moveIdx];

      this.boardEl.innerHTML = '';
      for (let vr = 0; vr < 8; vr++) {
        for (let vc = 0; vc < 8; vc++) {
          const r = flipped ? 7 - vr : vr;
          const c = flipped ? 7 - vc : vc;
          const isLight = (r + c) % 2 === 0;
          const sq = document.createElement('div');
          sq.className = `ch-sq ${isLight ? 'light' : 'dark'}`;
          sq.dataset.r = String(r);
          sq.dataset.c = String(c);

          if (this.lastMove) {
            if (
              (this.lastMove.from[0] === r && this.lastMove.from[1] === c) ||
              (this.lastMove.to[0] === r && this.lastMove.to[1] === c)
            ) {
              sq.classList.add('last-move');
            }
          }
          if (this.selected && this.selected[0] === r && this.selected[1] === c) {
            sq.classList.add('selected');
          }
          if (expected && this.hintLevel >= 1 && expected.from[0] === r && expected.from[1] === c) {
            sq.classList.add('hint-from');
          }
          if (expected && this.hintLevel >= 2 && expected.to[0] === r && expected.to[1] === c) {
            sq.classList.add('hint-to');
          }

          const piece = this.pos.board[r][c];
          if (piece) {
            const pColor = ChessPos.colorOf(piece);
            const pType = ChessPos.typeOf(piece);
            const holder = document.createElement('div');
            holder.className = `ch-piece ${pColor === 'w' ? 'w-piece' : 'b-piece'}`;
            holder.innerHTML = PIECE_SVG[pType] || '';
            sq.appendChild(holder);
          }

          // Legal move dot / capture ring
          if (legalFromSelected.some((m) => m.to[0] === r && m.to[1] === c)) {
            const dot = document.createElement('div');
            dot.className = piece ? 'ch-cap-ring' : 'ch-move-dot';
            sq.appendChild(dot);
          }

          // Subtle edge coordinates
          if (vc === 0) {
            const rankLbl = document.createElement('span');
            rankLbl.className = 'ch-coord-rank';
            rankLbl.textContent = String(8 - r);
            sq.appendChild(rankLbl);
          }
          if (vr === 7) {
            const fileLbl = document.createElement('span');
            fileLbl.className = 'ch-coord-file';
            fileLbl.textContent = String.fromCharCode(97 + c);
            sq.appendChild(fileLbl);
          }

          sq.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            this.onSquareClick(r, c);
          });
          this.boardEl.appendChild(sq);
        }
      }
    }

    onSquareClick(r, c) {
      if (!this.active || this.frozen || this.busy || this.solvedState || !this.pos) return;
      const clickedPiece = this.pos.board[r][c];
      const clickedColor = ChessPos.colorOf(clickedPiece);

      if (this.selected) {
        const [sr, sc] = this.selected;
        if (sr === r && sc === c) {
          this.selected = null;
          this.renderBoard();
          return;
        }
        // Check if clicking another own piece -> switch selection
        if (clickedColor === this.puzzle.playerColor) {
          this.selected = [r, c];
          this.renderBoard();
          return;
        }
        // Attempt move from selected -> (r, c)
        this.tryPlayerMove(sr, sc, r, c);
        return;
      }

      if (clickedColor === this.puzzle.playerColor) {
        this.selected = [r, c];
        this.renderBoard();
      }
    }

    tryPlayerMove(fr, fc, tr, tc) {
      const legal = this.pos.legalMoves().filter((m) => m.from[0] === fr && m.from[1] === fc && m.to[0] === tr && m.to[1] === tc);
      if (legal.length === 0) {
        this.selected = null;
        this.renderBoard();
        return;
      }

      const expected = this.puzzle.moves[this.moveIdx];
      let matched =
        expected &&
        expected.from[0] === fr &&
        expected.from[1] === fc &&
        expected.to[0] === tr &&
        expected.to[1] === tc;

      // Also accept any legal alternate mate-in-1 on the final move!
      let chosenMove = legal.find((m) => !expected || !expected.promo || m.promo === expected.promo) || legal[0];
      if (!matched && this.moveIdx === this.puzzle.moves.length - 1) {
        const mateAlt = legal.find((m) => this.pos.applyMove(m).isCheckmate());
        if (mateAlt) {
          matched = true;
          chosenMove = mateAlt;
        }
      }

      if (!matched) {
        this.audio.wrong();
        this.selected = null;
        this.feedbackEl.textContent = 'Not quite — try again';
        this.feedbackEl.className = 'ch-feedback err';
        this.renderBoard();
        const sq = this.boardEl.querySelector(`.ch-sq[data-r="${tr}"][data-c="${tc}"]`);
        if (sq) {
          sq.classList.add('wrong-flash');
          setTimeout(() => sq.classList.remove('wrong-flash'), 340);
        }
        return;
      }

      // Good move!
      const isCapture = Boolean(this.pos.board[tr][tc]);
      this.pos = this.pos.applyMove(chosenMove);
      this.lastMove = { from: [fr, fc], to: [tr, tc] };
      this.selected = null;
      this.hintLevel = 0;
      this.moveIdx += 1;
      this.audio.clack(isCapture);

      if (this.moveIdx >= this.puzzle.moves.length) {
        this.onPuzzleSolved();
        return;
      }

      this.feedbackEl.textContent = 'Nice! Keep going…';
      this.feedbackEl.className = 'ch-feedback ok';
      this.updateSideInfo();
      this.renderBoard();

      // Auto-play opponent reply
      this.busy = true;
      setTimeout(() => {
        if (!this.puzzle || this.moveIdx >= this.puzzle.moves.length) {
          this.busy = false;
          return;
        }
        const reply = this.puzzle.moves[this.moveIdx];
        const cap = Boolean(this.pos.board[reply.to[0]][reply.to[1]]);
        this.pos = this.pos.applyMove(reply);
        this.lastMove = { from: reply.from, to: reply.to };
        this.moveIdx += 1;
        this.busy = false;
        this.audio.clack(cap);
        this.updateSideInfo();
        this.renderBoard();
        if (this.moveIdx >= this.puzzle.moves.length) {
          this.onPuzzleSolved();
        }
      }, 330);
    }

    onPuzzleSolved() {
      this.solvedState = true;
      this.solvedCount += 1;
      this.audio.solved();
      this.feedbackEl.textContent = '✓ Solved! Next puzzle…';
      this.feedbackEl.className = 'ch-feedback ok';
      this.updateSideInfo();
      this.renderBoard();
      this.nextTimer = setTimeout(() => {
        this.loadNextPuzzle();
      }, 950);
    }

    triggerHint() {
      if (!this.active || this.frozen || this.solvedState || this.busy) return;
      this.hintLevel = Math.min(2, this.hintLevel + 1);
      const expected = this.puzzle && this.puzzle.moves[this.moveIdx];
      if (expected) {
        this.selected = [expected.from[0], expected.from[1]];
      }
      this.renderBoard();
    }

    handleKeyDown(e) {
      if (!this.active || this.frozen) return false;
      if (e.code === 'KeyH') {
        e.preventDefault();
        this.triggerHint();
        return true;
      }
      if (e.code === 'KeyN' || e.code === 'ArrowRight') {
        e.preventDefault();
        this.loadNextPuzzle();
        return true;
      }
      return false;
    }

    handleKeyUp() {}

    setActive(on) {
      this.active = Boolean(on);
      if (this.active && this.queue.length < 3 && this.postNative) {
        this.postNative({ type: 'requestChessPuzzles' });
      }
    }

    setFrozen(f) {
      this.frozen = Boolean(f);
    }
  }

  window.AntigravityDino = window.AntigravityDino || {};
  window.AntigravityDino.ChessMode = ChessMode;
})();
