const express = require('express');
const expressLayouts = require('express-ejs-layouts');
const bodyParser = require('body-parser');
const cookieParser = require('cookie-parser');
const fs = require('fs').promises;
const app = express();
const sqlite3 = require('sqlite3').verbose();
const session = require('express-session');
app.use(cookieParser());

const port = 6789;

// Configurare pentru sesiune
app.use(session({
    secret: 'cheie-secreta',
    resave: false,
    saveUninitialized: true,
}));

// Constante pentru limitarea încercărilor
const TIMP_BLOCAT = 0.2 * 60 * 1000; 
const MAX_INCERCARI_IP = 5; // Numărul maxim de încercări per IP 

// Constante pentru protecția împotriva resurselor necunoscute
const TIMP_BLOCAT_404 = 0.3 * 60 * 1000; 
const MAX_INCERCARI_404 = 3; // Numărul maxim de încercări 

// Map-uri pentru urmărirea încercărilor și blocărilor 
const IPblocat = new Map(); // IP -> timestamp deblocare 
const incercariIP = new Map(); // IP -> numărul de încercări (pentru autentificare)

// Map-uri separate pentru 404-uri
const IPblocat404 = new Map(); // IP -> timestamp deblocare pentru 404
const incercari404 = new Map(); // IP -> numărul de încercări 404

app.set('view engine', 'ejs');
app.use(expressLayouts);
app.use(express.static('public'));
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// Middleware pentru verificarea blocării IP-urilor 
app.use((req, res, next) => {
    const ip = req.ip || req.connection.remoteAddress;

    // Verificăm blocarea pentru autentificare
    if (IPblocat.has(ip)) {
        const timpDeblocare = IPblocat.get(ip);

        if (Date.now() < timpDeblocare) {
            const minuteRamase = Math.ceil((timpDeblocare - Date.now()) / (60 * 1000));
            return res.status(429).json({
                error: 'IP blocat din cauza prea multor încercări eșuate',
                message: `Încercați din nou în ${minuteRamase} minute`,
                timpDeblocare: new Date(timpDeblocare).toISOString()
            });
        } else {
            // Eliberăm blocarea când a expirat
            IPblocat.delete(ip);
            incercariIP.delete(ip);
        }
    }

    
    if (IPblocat404.has(ip)) {
        const timpDeblocare = IPblocat404.get(ip);

        if (Date.now() < timpDeblocare) {
            const secundeRamase = Math.ceil((timpDeblocare - Date.now()) / 1000);
            return res.status(403).send(`
                <h1>Acces Blocat!</h1>
                <p>Ați fost blocat temporar pentru că ați accesat prea multe resurse inexistente.</p>
                <p>Încercați din nou în ${secundeRamase} secunde.</p>
                <p><a href="/">Înapoi la pagina principală</a></p>
            `);
        } else {
            // Eliberăm blocarea când a expirat
            IPblocat404.delete(ip);
            incercari404.delete(ip);
        }
    }

    next();
});

// Middleware pentru sesiune
app.use((req, res, next) => {
    const utilizator = req.session?.utilizator;
    res.locals.utilizator = utilizator;
    res.locals.nume = utilizator?.nume || null;
    res.locals.prenume = utilizator?.prenume || null;
    next();
});

// Conexiune baza de date
const db = new sqlite3.Database("cumparaturi.db", (err) => {
    if (err) {
        console.error("A apărut o eroare la conectarea la baza de date.");
    } else {
        console.log("Conectarea la baza de date s-a făcut cu succes.");
    }
});

// Funcție pentru verificarea și actualizarea încercărilor pe IP 
function verificaIncercariIP(ip) {
    const incercariCurente = incercariIP.get(ip) || 0;
    
    if (incercariCurente >= MAX_INCERCARI_IP) {
        const timpDeblocare = Date.now() + TIMP_BLOCAT;
        IPblocat.set(ip, timpDeblocare);
        incercariIP.delete(ip);
        return {
            blocat: true,
            mesaj: `Prea multe încercări eșuate de pe acest IP. Blocat pentru ${TIMP_BLOCAT / (60 * 1000)} minute.`
        };
    }
    
    return { blocat: false };
}

// Funcție pentru înregistrarea unei încercări eșuate (doar pe IP)
function inregistreazaIncercareEsuata(ip) {
    const incercariCurenteIP = incercariIP.get(ip) || 0;
    incercariIP.set(ip, incercariCurenteIP + 1);
}

// Funcție pentru resetarea încercărilor la autentificare reușită (doar pe IP)
function reseteazaIncercari(ip) {
    incercariIP.delete(ip);
}

// Rutele existente
app.get("/", (req, res) => {
    const user = req.cookies.utilizator || null;
    res.render("index", {
        successMessage: null,
        utilizator: req.session.utilizator,
        produse: null,
    });
});

app.get('/autentificare', (req, res) => {
    const mesajEroare = req.cookies.mesajEroare || null;
    res.clearCookie("mesajEroare");
    res.render('autentificare', {
        mesajEroare,
    });
});


// Funcție îmbunătățită pentru verificarea autentificării cu limitări doar pe IP
app.post("/verificare-autentificare", async (req, res) => {
    console.log("Datele introduse la autentificare: ", req.body);

    const { username, parola } = req.body;
    const ip = req.ip || req.connection.remoteAddress;

    try {
        // Verificăm dacă IP-ul este blocat
        const verificareIP = verificaIncercariIP(ip);
        if (verificareIP.blocat) {
            return res.status(429).json({
                error: 'IP blocat',
                message: verificareIP.mesaj
            });
        }

        // Încărcăm lista de utilizatori
        const rawdata = await fs.readFile('utilizatori.json', 'utf8');
        const listaUtilizatori = JSON.parse(rawdata);
        const user = listaUtilizatori.find(u => u.username === username && u.parola === parola);

        if (user) {
            // Autentificare reușită
            reseteazaIncercari(ip);
            
            req.session.utilizator = {
                username: user.username,
                nume: user.nume || "",
                prenume: user.prenume || "",
                rol: user.rol || ""
            };
            
            console.log(`Autentificare reușită pentru utilizatorul: ${username} de pe IP: ${ip}`);
            res.redirect("/");
        } else {
            // Autentificare eșuată - înregistrăm încercarea pentru IP
            inregistreazaIncercareEsuata(ip);
            
            const incercariRamase = MAX_INCERCARI_IP - (incercariIP.get(ip) || 0);
            
            let mesajEroare = "Utilizator sau parolă greșite!";
        
            console.log(`Încercare eșuată pentru utilizatorul: ${username} de pe IP: ${ip}. Încercări rămase: ${incercariRamase}`);
            
            res.cookie("mesajEroare", mesajEroare);
            res.redirect("/autentificare");
        }

    } catch (error) {
        console.error('Eroare la citirea JSON:', error);
        res.status(500).send('Eroare la încărcarea datelor utilizatori');
    }
});



app.get('/chestionar', async (req, res) => {
    try {
        const rawdata = await fs.readFile('intrebari.json', 'utf8');
        const intrebari = JSON.parse(rawdata);
        
        res.render('chestionar', {
            title: "Chestionar despre Componente PC",
            intrebari: intrebari
        });
    } catch (error) {
        console.error('Eroare la citirea fișierului JSON:', error);
        res.status(500).send('Eroare la încărcarea chestionarului');
    }
});

//adaugare in cosul de cumparaturi
app.post('/adaugare-cos',(req,res) =>{
     if(!req.session.utilizator)
        return res.redirect("/autentificare");

     //initializare cos daca nu exista
     if(!req.session.cos)
        req.session.cos=[];

     
     //adaugarea in cos a produsului
     const idProd=parseInt(req.body.id);
     req.session.cos.push(idProd);

     console.log("Coșul dumneavoastră: ", req.session.cos);
     res.redirect('/');
});


app.get('/vizualizare-cos',(req,res) => {
    if(!req.session.utilizator)
    {
        return res.redirect("/autentificare");
    }

    const cos=req.session.cos || [];

    if(cos.length===0)
    {
        return res.render("vizualizare-cos",{produse: [] });
    }

    const ph=cos.map(()=> '?').join(',');

    const sql=`SELECT * FROM produse WHERE id IN  (${ph})`;

    db.all(sql,cos,(err,rows) => {
        if(err)
        {
            console.err("Eroare la gasirea produselor din cos",err.message);
            return res.status(500).send("Eroare la incarcarea produselor din cos.");
        }

        res.render('vizualizare-cos',{produse: rows, mesaj:null});
    });

 
});
// formular asincron
app.post('/rezultat-chestionar', async (req, res) => {
    try {
        // Afișăm răspunsurile pentru debugging
        const raspunsuriUtilizator = req.body;

        // Citim întrebările cu răspunsurile corecte folosind metoda asincronă cu await
        const rawdata = await fs.readFile('intrebari.json', 'utf8');  
        const intrebari = JSON.parse(rawdata);
        
        // Calculăm nr de răspunsuri corecte
        let numarRaspunsuriCorecte = 0;

        // Verificăm răspunsul fiecărei întrebări
        intrebari.forEach((intrebare, index) => {
            let raspunsU = raspunsuriUtilizator[`q${index}`];

            if (raspunsU !== undefined) {
                let raspunsCorect = intrebare.corect;
                if (parseInt(raspunsU) === raspunsCorect) {
                    numarRaspunsuriCorecte++;
                }
            }
        });

        // Calculăm procentajul
        const procentajCorect = Math.round((numarRaspunsuriCorecte / intrebari.length) * 100);

        // Trimitem rezultatele către view
        res.render('rezultat-chestionar', {
            title: 'Rezultate Chestionar',
            numarRaspunsuriCorecte: numarRaspunsuriCorecte,
            totalIntrebari: intrebari.length,
            procentajCorect: procentajCorect
        });
    } catch (error) {
        console.error('Eroare la procesarea rezultatelor:', error);
        res.status(500).send('Eroare la procesarea rezultatelor chestionarului');
    }
});



//ruta pentru creearea BD
app.get('/creare-bd',(req,res) => {
    const bazaDeDate=new sqlite3.Database('cumparaturi.db');

    bazaDeDate.serialize(()=>
    {
        bazaDeDate.run(
      `CREATE TABLE IF NOT EXISTS produse (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nume TEXT NOT NULL,
      pret REAL NOT NULL)`,
      (err)=>
      {
        if(err){
             console.error("Eroare la crearea tabelului: ", err.message);
          return res.status(500).send("Eroare la crearea tabelei produse.");
        }
        console.log("Tabela produse a fost creată cu succes.");
        res.redirect("/");
      }
    );
    });
    bazaDeDate.close;
});


app.post("/inserare-bd", (req, res) => {
  // extrage date 
  const { nume, pret } = req.body;

  if (!nume || !pret) {
    return res.status(400).send("Lipsesc datele necesare pentru produs.");
  }

  const bazaDeDate = new sqlite3.Database("cumparaturi.db");

  bazaDeDate.run(
    `INSERT INTO produse (nume, pret) VALUES (?, ?)`,
    [nume, pret],
    function (err) {
      if (err) {
        console.error("Eroare la inserarea produsului:", err.message);
        return res.status(500).send("Eroare la inserarea produsului.");
      }
      console.log(`Produsul ${nume} a fost adăugat cu succes cu id-ul ${this.lastID}.`);
     
      res.redirect("/admin");
    }
  );

  bazaDeDate.close();
});


//incarcarea bazei de date in site
app.get("/incarcare-bd", (req, res) => {
    const db = new sqlite3.Database("cumparaturi.db");

    db.all("SELECT * FROM produse", (err, rows) => {
        if (err) {
            console.error("Eroare la interogare:", err.message);
            res.status(500).send("Eroare la citirea bazei de date.");
        } else {
            
            res.render("index", { produse: rows, utilizator: req.session.utilizator });
        }
    });

    db.close();
});

app.get("/admin",(req,res) =>{
    if(!req.session.utilizator || req.session.utilizator.rol !== "admin")
    {   
         return res.status(400).send("Acces interzis, nu sunteti admin!");
    }
    res.render("admin",{
        successMessage:"Produs adăugat cu succes!"
    });
});
//delogare
app.post('/logout', (req,res) =>{
    req.session.destroy(err =>
    {
        if(err)
        {
            return res.send('Eroare la delogare');
        }
        res.redirect('/');
    }
    );
});

// Middleware pentru gestionarea 404-urilor (la sfârșitul tuturor rutelor)
app.use((req, res, next) => {
    const ip = req.ip || req.connection.remoteAddress;
    
    // Incrementăm contorul pentru 404-uri
    const count = incercari404.get(ip) || 0;
    const countNou = count + 1;
    incercari404.set(ip, countNou);
    
    // Blocăm IP-ul dacă depășește limita
    if (countNou >= MAX_INCERCARI_404) {
        const timpDeblocare = Date.now() + TIMP_BLOCAT_404;
        IPblocat404.set(ip, timpDeblocare);
        incercari404.delete(ip); // resetăm numărătoarea după blocare
        
        console.log(`IP blocat pentru ${MAX_INCERCARI_404} încercări 404: ${ip}`);
        return res.status(403).send(`
            <h1>Acces Blocat!</h1>
            <p>Ați fost blocat temporar pentru că ați accesat prea multe resurse inexistente.</p>
            <p>Blocat pentru ${TIMP_BLOCAT_404 / 1000} secunde.</p>
            <p><a href="/">Înapoi la pagina principală</a></p>
        `);
    }
    
    console.log(`IP ${ip} - încercarea ${countNou}/${MAX_INCERCARI_404} pentru resursa inexistentă: ${req.originalUrl}`);
    
    // Trimitem răspunsul 404
    res.status(404).send(`
        <h1>404 - Pagina nu a fost găsită</h1>`)
        
});

app.listen(port, () => console.log(`Serverul rulează la adresa http://localhost:${port}/`));