const express = require('express');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const db = require('./database');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http);

// EJS 設定
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// 静的ファイル
app.use(express.static('public'));
app.use(express.urlencoded({ extended: true }));

// ユーザー一覧ページ（検索付き）
app.get('/users', (req, res) => {
  const q = req.query.q || '';
  const sql = `
    SELECT id, name FROM users
    WHERE name LIKE ?
    ORDER BY name
  `;
  const params = [`%${q}%`];
  db.all(sql, params, (err, users) => {
    if (err) return res.status(500).send(err.message);
    res.render('users', { users, query: q });
  });
});

// 友達一覧ページ（例）
app.get('/friends', (req, res) => {
  const userId = 1; // 仮のログインユーザーID
  const sql = `
    SELECT u.id, u.name
    FROM friends f
    JOIN users u ON u.id = f.friend_id
    WHERE f.user_id = ?
  `;
  db.all(sql, [userId], (err, friends) => {
    if (err) return res.status(500).send(err.message);
    res.render('friends', { friends });
  });
});

// 個別チャットページ（誰にするか選ぶ）
app.get('/chat/:friendId', (req, res) => {
  const userId = 1;
  const friendId = req.params.friendId;

  // チャットID取得・作成
  const sql = `
    SELECT id FROM direct_chats
    WHERE (user1_id = ? AND user2_id = ?)
       OR (user1_id = ? AND user2_id = ?)
  `;
  const params = [userId, friendId, friendId, userId];
  db.get(sql, params, (err, row) => {
    if (err) return res.status(500).send(err.message);
    if (!row) {
      const insert = `
        INSERT INTO direct_chats (user1_id, user2_id) VALUES (?, ?)
      `;
      db.run(insert, [userId, friendId], function(err) {
        if (err) return res.status(500).send(err.message);
        res.render('chat', { type: 'direct', id: this.lastID, friendId, userId });
      });
    } else {
      res.render('chat', { type: 'direct', id: row.id, friendId, userId });
    }
  });
});

// グループチャット作成ページ
app.get('/groups/new', (req, res) => {
  res.render('group-create');
});

// グループチャット作成処理
app.post('/groups', (req, res) => {
  const { name, invitePolicy } = req.body;
  const created_by = 1; // 仮のログインユーザーID

  const insert = `
    INSERT INTO groups (name, created_by, invite_policy) VALUES (?, ?, ?)
  `;
  db.run(insert, [name, created_by, invitePolicy], function(err) {
    if (err) return res.status(500).send(err.message);

    // 作成者は最初から参加
    const insertUser = `
      INSERT INTO group_users (group_id, user_id) VALUES (?, ?)
    `;
    db.run(insertUser, [this.lastID, created_by], (err) => {
      if (err) return res.status(500).send(err.message);
      res.redirect(`/groups/${this.lastID}`);
    });
  });
});

// グループチャットページ
app.get('/groups/:id', (req, res) => {
  const userId = 1;
  const groupId = req.params.id;

  // チャットできるかチェック
  const check = `
    SELECT * FROM group_users WHERE group_id = ? AND user_id = ?
  `;
  db.get(check, [groupId, userId], (err, row) => {
    if (err || !row) return res.status(403).send('Access denied');
    res.render('chat', { type: 'group', id: groupId, userId });
  });
});

// Socket.IO（チャット送受信）
io.on('connection', (socket) => {
  socket.on('join', (data) => {
    if (data.type === 'direct') {
      socket.join(`direct_${data.id}`);
    } else if (data.type === 'group') {
      socket.join(`group_${data.id}`);
    }
  });

  socket.on('message', (data) => {
    if (data.type === 'direct') {
      socket.to(`direct_${data.id}`).emit('message', data);
    } else if (data.type === 'group') {
      socket.to(`group_${data.id}`).emit('message', data);
    }
  });
});


  // トップページ（例）
app.get('/', (req, res) => {
  res.render('home', { title: 'チャットアプリトップ' });
});



const PORT = process.env.PORT || 3000;
http.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});