const express = require('express');
const expressLayouts = require('express-ejs-layouts');
const bodyParser = require('body-parser');
const cookieParser = require('cookie-parser');
const fs = require('fs').promises; // Folosim varianta cu promises pentru operații asincrone
const app = express();
const sqlite3=require('sqlite3').verbose();
const session=require('express-session');
app.use(cookieParser());

const port = 6789;

//configurare pentru sesiune
app.use(session({
    secret: 'cheie-secreta',
    resave:false,
    saveUninitialized:true,
}));

const TIMP_BLOCAT=0.3*60*1000;
//retinem IP care o sa fie blocat
const IPblocat=new Map();
const incercari=new Map();
app.set('view engine', 'ejs');

app.use(expressLayouts);

// directorul 'public' va conține toate resursele accesibile direct de către client
app.use(express.static('public'));

// parsarea datelor din formulare
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

app.use((req, res, next) => {
    const ip = req.ip;

    if (IPblocat.has(ip)) {
        const timpDeblocare = IPblocat.get(ip);

        if (Date.now() < timpDeblocare) {
            return res.status(403).send('Acces Blocat!');
        } else {
            IPblocat.delete(ip); // Eliberăm blocarea când a expirat
            incercari.delete(ip);
        }
    }

    next();
});


//pentru ca toate view-urile sa vada sesiunea
 app.use((req, res, next) => {
     const utilizator = req.session?.utilizator;
    res.locals.utilizator = utilizator;
    res.locals.nume = utilizator?.nume || null;
    res.locals.prenume = utilizator?.prenume || null;
    next();
 });


 //conexiune BAZA DE DATE
 // creez conexiunea la baza de date SQLite
const db = new sqlite3.Database("cumparaturi.db", (err) => {
  if (err) {
    console.error("A apărut o eroare la conectarea la baza de date.");
  } else {
    console.log("Conectarea la baza de date s-a făcut cu succes.");
  }
});


//index
app.get("/", (req, res) => {
    const user=req.cookies.utilizator || null;
    res.render("index", {
      successMessage: null,
      utilizator: req.session.utilizator,
      produse: null,
    });
});



//ruta catre pagina de autentificare
app.get('/autentificare',(req,res)=>
{
    const mesajEroare=req.cookies.mesajEroare || null;

    //stergem cookie-ul, altfel va aparea "eroare" mereu in pagina de autentificare
    res.clearCookie("mesajEroare");
    res.render('autentificare',{
        mesajEroare,
});
});


// ruta pentru chestionar - varianta asincronă
app.get('/chestionar', async (req, res) => {
    try {
        // Citim întrebările din JSON folosind metoda asincronă cu await
        const rawdata = await fs.readFile('intrebari.json', 'utf8');  // await aici este esențial pentru asincron
        const intrebari = JSON.parse(rawdata);
        
        // Trimitem întrebările către view
        res.render('chestionar', {
            title: "Chestionar despre Componente PC",
            intrebari: intrebari

        });
    } catch (error) {
        console.error('Eroare la citirea fișierului JSON:', error);
        res.status(500).send('Eroare la încărcarea chestionarului');
    }
});

//functie pentru verificare aautentificarii corecte, functie asincrona
app.post("/verificare-autentificare", async(req, res) => {
  console.log("Datele introduse la autentificare: ", req.body);

  const { username, parola} = req.body;
try{
  const rawdata=await fs.readFile('utilizatori.json','utf8');
  const listaUtilizatori=JSON.parse(rawdata);
  const user = listaUtilizatori.find ( u => u.username === username && u.parola === parola );
  
  if (user) {
        req.session.utilizator = {
            username: user.username,
            nume: user.nume || "",
            prenume: user.prenume || "",
            rol: user.rol || ""
        };
        res.redirect("/");
        
    }
    else {
        res.cookie("mesajEroare", "Utilizator sau parola gresite!");
        res.redirect("/autentificare");
    }


}catch(error)
{
    console.error('Eroarea la citirea JSON:',error);
    res.status(500).send('Eroare la incarcarea JSON');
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

app.use((req, res, next) => {
    const ip = req.ip;

    var count=incercari.get(ip) || 0;
    count++;
    incercari.set(ip,count);
    // Blocăm IP-ul doar dacă nu este deja blocat (ca să nu reseteze timerul la fiecare cerere 404)
    if (count >= 3) {
    IPblocat.set(ip, Date.now() + TIMP_BLOCAT);
    incercari.delete(ip); // resetăm numărătoarea după blocare
    console.log(`IP blocat pentru că a depășit 3 încercări: ${ip}`);
    return res.status(403).send('Ai fost blocat temporar pentru prea multe încercări de accesare a resurselor inexistente.');
  }

  console.log(`IP ${ip} a avut încercarea ${count} de acces la resursa inexistentă.`);

  res.status(404).send('Resursă inexistentă.');
});
app.listen(port, () => console.log(`Serverul rulează la adresa http://localhost:${port}/`));