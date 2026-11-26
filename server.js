const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const bodyParser = require('body-parser');

const app = express();
app.use(cors());
app.use(bodyParser.json());

// --- DATABASE CONNECTION ---
const db = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: '', // ⚠️ IMPORTANT: If you set a password for MySQL, put it here. Otherwise leave empty.
    database: 'mini_crm'
});

db.connect((err) => {
    if (err) {
        console.error('Error connecting to MySQL:', err);
        return;
    }
    console.log('Connected to MySQL database.');
});

// ==========================================
// --- BONUS ROUTES (Must be before /:id) ---
// ==========================================

// BONUS: Dashboard Counts
app.get('/api/leads/stats', (req, res) => {
    const query = 'SELECT status, COUNT(*) as count FROM leads GROUP BY status';
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// BONUS: CSV Export
app.get('/api/leads/export', (req, res) => {
    const query = 'SELECT id, name, phone, email, source, status, notes, created_at FROM leads ORDER BY created_at DESC';
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        
        // Create CSV string
        let csv = 'ID,Name,Phone,Email,Source,Status,Notes,Created At\n';
        results.forEach(row => {
            // Escape quotes inside notes to prevent CSV breaking
            const safeNotes = row.notes ? `"${row.notes.replace(/"/g, '""')}"` : '';
            const safeEmail = row.email || '';
            csv += `${row.id},${row.name},${row.phone},${safeEmail},${row.source},${row.status},${safeNotes},${row.created_at}\n`;
        });

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename="leads_export.csv"');
        res.status(200).send(csv);
    });
});

// ==========================================
// --- CORE CRUD ROUTES ---
// ==========================================

// 1. CREATE: Add a new lead
app.post('/api/leads', (req, res) => {
    const { name, phone, email, source, status, notes } = req.body;

    // Server-side validation
    if (!name || !phone || !source) {
        return res.status(400).json({ error: 'Name, Phone, and Source are required.' });
    }
    if (phone.length !== 10 || isNaN(phone)) {
        return res.status(400).json({ error: 'Phone must be exactly 10 digits.' });
    }
    if (email) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
            return res.status(400).json({ error: 'Invalid email format.' });
        }
    }

    const finalStatus = status || 'New';
    const query = 'INSERT INTO leads (name, phone, email, source, status, notes) VALUES (?, ?, ?, ?, ?, ?)';
    
    db.query(query, [name, phone, email || null, source, finalStatus, notes || null], (err, result) => {
        if (err) {
            if (err.code === 'ER_DUP_ENTRY') {
                return res.status(400).json({ error: 'Phone number already exists.' });
            }
            return res.status(500).json({ error: err.message });
        }
        res.status(201).json({ id: result.insertId, message: 'Lead created successfully' });
    });
});

// 2. READ: Get all leads (with Search & Filter)
app.get('/api/leads', (req, res) => {
    const { search, status } = req.query;
    let query = 'SELECT * FROM leads WHERE 1=1';
    let queryParams = [];

    // Search by name or phone
    if (search) {
        query += ' AND (name LIKE ? OR phone LIKE ?)';
        queryParams.push(`%${search}%`, `%${search}%`);
    }

    // Filter by status
    if (status && status !== 'All') {
        query += ' AND status = ?';
        queryParams.push(status);
    }

    query += ' ORDER BY created_at DESC';

    db.query(query, queryParams, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// 3. UPDATE: Edit a lead
app.put('/api/leads/:id', (req, res) => {
    const { id } = req.params;
    const { name, phone, email, source, status, notes } = req.body;

    if (!name || !phone || !source) {
        return res.status(400).json({ error: 'Name, Phone, and Source are required.' });
    }
    if (phone.length !== 10 || isNaN(phone)) {
        return res.status(400).json({ error: 'Phone must be exactly 10 digits.' });
    }

    const query = 'UPDATE leads SET name=?, phone=?, email=?, source=?, status=?, notes=? WHERE id=?';
    
    db.query(query, [name, phone, email || null, source, status, notes || null, id], (err, result) => {
        if (err) {
            if (err.code === 'ER_DUP_ENTRY') {
                return res.status(400).json({ error: 'Phone number already exists.' });
            }
            return res.status(500).json({ error: err.message });
        }
        res.json({ message: 'Lead updated successfully' });
    });
});

// 4. DELETE: Delete a lead
app.delete('/api/leads/:id', (req, res) => {
    const { id } = req.params;
    const query = 'DELETE FROM leads WHERE id = ?';
    
    db.query(query, [id], (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Lead deleted successfully' });
    });
});

// ==========================================
// --- FOLLOW-UPS ROUTES ---
// ==========================================

// Get follow-ups for a specific lead
app.get('/api/leads/:id/followups', (req, res) => {
    const { id } = req.params;
    const query = 'SELECT * FROM followups WHERE lead_id = ? ORDER BY followup_date ASC';
    db.query(query, [id], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// Add a follow-up
app.post('/api/leads/:id/followups', (req, res) => {
    const { id } = req.params;
    const { followup_date, remark } = req.body;
    
    if (!followup_date) return res.status(400).json({ error: 'Date is required.' });

    const query = 'INSERT INTO followups (lead_id, followup_date, remark) VALUES (?, ?, ?)';
    db.query(query, [id, followup_date, remark], (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.status(201).json({ message: 'Follow-up added' });
    });
});

// ==========================================
// --- SERVER START ---
// ==========================================
const PORT = 3000;
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});