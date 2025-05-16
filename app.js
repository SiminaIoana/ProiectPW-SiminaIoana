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



app.set('view engine', 'ejs');

app.use(expressLayouts);

// directorul 'public' va conține toate resursele accesibile direct de către client
app.use(express.static('public'));

// parsarea datelor din formulare
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));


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

    db.all(`SELECT * FROM produse`,[],(err,rows)=> {
    if (err) {
      console.error(
        "Eroare la încărcarea produselor din baza de date în ruta /."
      );
      return res.status(500).send("Eroare server.");
    }
    res.render("index", {
      successMessage: null,
      utilizator: req.session.utilizator,
      produse: rows,
    });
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


//inserare in BD
app.get("/inserare-bd",(req,res) =>{
    const bazaDeDate=new sqlite3.Database('cumparaturi.db',(err)=>{
          if (err) {
            console.error('Eroare la deschiderea bazei de date:', err.message);
            res.status(500).send('Eroare la conectarea la baza de date');
            return;
        }
    });

    //produsele pe care le vom adauga
    const produse =[
        {nume:'Memorie RAM 16GB', pret: 300},
        {nume:'Placa VIDEO NVIDIA', pret: 1900},
        {nume:'SSD 1TB',pret:400},
        {nume:'Placa de baza MSI', pret: 700},
        {nume:'Mouse Lenovo', pret:150}

    ];

    //inserare in baza de date
    const insertQ=`INSERT INTO produse (nume, pret) VALUES (?,?)`;

    //tranzactie
    bazaDeDate.serialize(()=>{
        const st=bazaDeDate.prepare(insertQ);

        for(let p of produse)
        {
            st.run(p.nume,p.pret);
        }

        st.finalize((err) =>{
            if(err)
            {
                console.error("Eroare la inserare produse: ", err.message);
                return res.status(500).send("Eroare la inserare.");
            }
            console.log('Produsele au fost introduse cu succes in baza de date.');
            res.redirect("/");
        });
    });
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
            // Render cu produse doar când apeși pe buton
            res.render("index", { produse: rows, utilizator: req.session.utilizator });
        }
    });

    db.close();
});

app.get("/admin",(req,res) =>{
    if(!req.session.utilizator || req.session.utilizator.rol !== "admin")
    {    return res.status(400).send("Acces interzis, nu sunteti admin!");
    }
    res.render("admin");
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

app.listen(port, () => console.log(`Serverul rulează la adresa http://localhost:${port}/`));