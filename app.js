const express = require('express');
const expressLayouts = require('express-ejs-layouts');
const bodyParser = require('body-parser');
const fs = require('fs');
const app = express();
const port = 6789;

// directorul 'views' va conține fișierele .ejs (html + js executat la server)
app.set('view engine', 'ejs');

// suport pentru layout-uri - implicit fișierul care reprezintă template-ul site-ului
app.use(expressLayouts);

// directorul 'public' va conține toate resursele accesibile direct de către client
app.use(express.static('public'));

// parsarea datelor din formulare
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// ruta principală
app.get('/', (req, res) => res.send('Hello World'));

// ruta pentru chestionar
app.get('/chestionar', (req, res) => {
    // Citim întrebările din JSON
    const rawdata = fs.readFileSync('intrebari.json');
    const intrebari = JSON.parse(rawdata);
    
    // Trimitem întrebările către view
    res.render('chestionar', { intrebari: intrebari });
});

// procesarea formularului
app.post('/rezultat-chestionar', (req, res) => {
    // Afișăm răspunsurile pentru debugging
    console.log(req.body);
    
    // Trimitem răspunsul simplu
    res.send("Formular primit: " + JSON.stringify(req.body));
});

app.listen(port, () => console.log(`Serverul rulează la adresa http://localhost:${port}/`));