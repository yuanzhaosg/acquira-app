import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_KEY!
)

const GOOGLE_API_KEY = process.env.GOOGLE_MAPS_API_KEY ?? process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY
// Dynamic radius based on postcode density
// Dense urban (<20 km²) → 2km, suburban (20-80 km²) → 3km, outer/regional (>80 km²) → 5km
function getRadiusKm(postcodeAreaKm2: number | undefined): number {
  if (!postcodeAreaKm2 || postcodeAreaKm2 <= 0) return 3
  if (postcodeAreaKm2 < 20)  return 2   // dense urban
  if (postcodeAreaKm2 < 80)  return 3   // suburban
  return 5                               // outer / regional
}
function getRadiusLabel(radiusKm: number): string {
  if (radiusKm === 2) return 'dense urban'
  if (radiusKm === 3) return 'suburban'
  return 'outer/regional'
}
interface NearbyCentreRow {
  service_id?: string
  service_name?: string
  suburb?: string
  nqs_rating?: string
  licensed_places?: number | null
  distance_m?: number | null
  lat?: number | null
  lng?: number | null
}

// ── ABS 2021 Census: Kids aged 0–4 by postcode (VIC) ──────────────────────────
// Source: ABS Census 2021 G04A, POA geography, Age_yr_0_4_P
// 694 VIC postcodes (3000–3999, 8000–8999), inline for zero-latency lookup
const ABS_KIDS_0_4: Record<string, number> = {"3000":697,"3002":110,"3003":250,"3004":362,"3006":702,"3008":695,"3011":1156,"3012":1716,"3013":1050,"3015":1459,"3016":647,"3018":782,"3019":521,"3020":2562,"3021":3152,"3022":222,"3023":4013,"3024":3316,"3025":1024,"3026":709,"3027":882,"3028":1732,"3029":12499,"3030":9526,"3031":1041,"3032":1674,"3033":807,"3034":633,"3036":272,"3037":2818,"3038":1125,"3039":749,"3040":1089,"3041":549,"3042":1020,"3043":1021,"3044":1691,"3045":3,"3046":2636,"3047":1554,"3048":1218,"3049":539,"3051":548,"3052":195,"3053":310,"3054":328,"3055":705,"3056":983,"3057":489,"3058":1954,"3059":1529,"3060":1082,"3061":335,"3062":0,"3063":15,"3064":10644,"3065":453,"3066":380,"3067":340,"3068":891,"3070":1153,"3071":976,"3072":1789,"3073":3105,"3074":1121,"3075":1486,"3076":2245,"3078":611,"3079":735,"3081":928,"3082":1427,"3083":1526,"3084":1309,"3085":868,"3087":584,"3088":1560,"3089":739,"3090":78,"3091":42,"3093":191,"3094":579,"3095":1475,"3096":89,"3097":56,"3099":269,"3101":947,"3102":303,"3103":522,"3104":732,"3105":485,"3106":717,"3107":696,"3108":1150,"3109":1477,"3111":527,"3113":400,"3114":114,"3115":124,"3116":805,"3121":1157,"3122":846,"3123":619,"3124":892,"3125":602,"3126":253,"3127":727,"3128":839,"3129":890,"3130":1502,"3131":1289,"3132":997,"3133":1011,"3134":1870,"3135":1276,"3136":2866,"3137":930,"3138":1551,"3139":906,"3140":967,"3141":690,"3142":405,"3143":430,"3144":434,"3145":1092,"3146":1241,"3147":787,"3148":563,"3149":1552,"3150":2296,"3151":425,"3152":1726,"3153":1293,"3154":256,"3155":1439,"3156":2130,"3158":396,"3159":149,"3160":493,"3161":872,"3162":954,"3163":1614,"3165":1709,"3166":1283,"3167":553,"3168":816,"3169":1112,"3170":1090,"3171":1178,"3172":1094,"3173":1868,"3174":2488,"3175":3467,"3177":896,"3178":1594,"3179":285,"3180":394,"3181":695,"3182":654,"3183":988,"3184":697,"3185":714,"3186":909,"3187":741,"3188":875,"3189":419,"3190":753,"3191":433,"3192":1420,"3193":724,"3194":597,"3195":1886,"3196":1677,"3197":708,"3198":1179,"3199":3076,"3200":376,"3201":1507,"3202":139,"3204":1567,"3205":482,"3206":507,"3207":836,"3211":56,"3212":1218,"3213":228,"3214":1393,"3215":1180,"3216":3237,"3217":2094,"3218":1030,"3219":972,"3220":786,"3221":41,"3222":950,"3223":279,"3224":866,"3225":176,"3226":1003,"3227":196,"3228":1631,"3230":161,"3231":42,"3232":40,"3233":87,"3234":11,"3235":22,"3236":10,"3237":8,"3238":9,"3239":23,"3240":138,"3241":193,"3242":65,"3243":12,"3249":153,"3250":690,"3251":24,"3254":22,"3260":208,"3264":96,"3265":170,"3266":141,"3267":5,"3268":125,"3269":42,"3270":20,"3271":6,"3272":82,"3273":3,"3274":22,"3275":26,"3276":22,"3277":100,"3278":22,"3279":22,"3280":1731,"3281":109,"3282":158,"3283":83,"3284":176,"3285":63,"3286":15,"3287":23,"3289":47,"3292":9,"3293":15,"3294":41,"3300":588,"3301":62,"3302":8,"3303":12,"3304":132,"3305":599,"3309":3,"3310":3,"3311":57,"3312":62,"3314":36,"3315":74,"3317":13,"3318":76,"3319":23,"3321":134,"3322":10,"3323":10,"3324":30,"3325":27,"3328":169,"3329":20,"3330":11,"3331":545,"3332":62,"3333":38,"3334":20,"3335":728,"3336":2117,"3337":3122,"3338":3805,"3340":1694,"3341":83,"3342":228,"3345":90,"3350":3751,"3351":507,"3352":1137,"3355":667,"3356":886,"3357":170,"3358":348,"3360":34,"3361":15,"3363":187,"3364":111,"3370":97,"3371":25,"3373":95,"3374":10,"3375":13,"3377":451,"3378":7,"3379":33,"3380":314,"3381":69,"3384":30,"3385":21,"3387":15,"3388":26,"3390":53,"3391":11,"3392":12,"3393":133,"3395":23,"3396":32,"3400":921,"3401":228,"3407":15,"3409":41,"3412":21,"3413":10,"3414":88,"3415":3,"3418":160,"3419":51,"3420":28,"3423":19,"3424":21,"3427":523,"3428":27,"3429":2348,"3430":15,"3431":225,"3432":0,"3433":12,"3434":432,"3435":179,"3437":747,"3438":140,"3440":103,"3441":88,"3442":417,"3444":451,"3446":61,"3447":13,"3448":59,"3450":275,"3451":281,"3453":71,"3458":110,"3460":88,"3461":144,"3462":49,"3463":74,"3464":59,"3465":413,"3467":67,"3468":9,"3469":5,"3472":58,"3475":15,"3477":36,"3478":116,"3480":92,"3482":9,"3483":45,"3485":4,"3487":0,"3488":0,"3489":5,"3490":56,"3491":7,"3494":24,"3496":348,"3498":341,"3500":2039,"3501":120,"3505":279,"3506":6,"3507":7,"3509":8,"3512":21,"3515":247,"3516":26,"3517":62,"3518":41,"3520":8,"3521":41,"3522":14,"3523":141,"3525":56,"3527":28,"3529":6,"3530":0,"3531":12,"3533":38,"3537":50,"3540":0,"3542":0,"3544":9,"3546":15,"3549":248,"3550":2134,"3551":2448,"3555":1182,"3556":872,"3557":65,"3558":53,"3559":26,"3561":194,"3562":14,"3563":45,"3564":867,"3565":6,"3566":26,"3567":26,"3568":127,"3570":30,"3571":20,"3572":10,"3573":17,"3575":37,"3576":3,"3579":272,"3580":56,"3581":6,"3583":6,"3584":69,"3585":761,"3586":34,"3588":18,"3589":24,"3590":11,"3591":10,"3594":18,"3595":34,"3596":5,"3597":30,"3599":12,"3607":4,"3608":151,"3610":61,"3612":58,"3614":58,"3616":284,"3617":7,"3618":33,"3620":429,"3621":145,"3622":35,"3623":35,"3624":43,"3629":497,"3630":2050,"3631":952,"3633":23,"3634":87,"3635":21,"3636":266,"3637":52,"3638":108,"3639":15,"3640":54,"3641":65,"3644":459,"3646":26,"3647":0,"3649":18,"3658":360,"3659":29,"3660":310,"3662":110,"3663":3,"3664":57,"3665":16,"3666":216,"3669":72,"3670":22,"3672":506,"3673":62,"3675":80,"3677":1010,"3678":336,"3682":33,"3683":70,"3685":136,"3687":49,"3688":94,"3690":2087,"3691":875,"3695":25,"3697":23,"3698":43,"3699":44,"3700":79,"3701":40,"3704":0,"3705":3,"3707":89,"3708":6,"3709":9,"3711":27,"3712":14,"3713":29,"3714":167,"3715":12,"3717":134,"3718":0,"3719":9,"3720":21,"3722":265,"3723":113,"3725":42,"3726":12,"3727":13,"3728":47,"3730":441,"3732":33,"3733":11,"3735":36,"3737":183,"3738":5,"3739":3,"3740":69,"3741":119,"3744":21,"3746":14,"3747":214,"3749":99,"3750":2867,"3751":9,"3752":1509,"3753":497,"3754":4557,"3755":9,"3756":1429,"3757":529,"3758":134,"3759":37,"3760":10,"3761":52,"3762":7,"3763":82,"3764":602,"3765":446,"3766":76,"3767":56,"3770":206,"3775":232,"3777":539,"3778":3,"3779":13,"3781":345,"3782":400,"3783":135,"3785":4,"3786":76,"3787":33,"3788":87,"3789":13,"3791":44,"3792":55,"3793":185,"3795":70,"3796":673,"3797":194,"3799":258,"3802":1374,"3803":752,"3804":356,"3805":3738,"3806":2837,"3807":404,"3808":152,"3809":1972,"3810":4586,"3812":120,"3813":34,"3814":142,"3815":267,"3816":239,"3818":1162,"3820":1234,"3821":161,"3822":49,"3823":111,"3824":300,"3825":1075,"3831":103,"3832":17,"3833":3,"3835":30,"3840":979,"3842":294,"3844":1800,"3847":140,"3850":894,"3851":250,"3852":0,"3854":78,"3856":61,"3857":18,"3858":141,"3859":59,"3860":412,"3862":220,"3864":7,"3865":27,"3869":91,"3870":42,"3871":139,"3873":14,"3874":10,"3875":1087,"3878":38,"3880":104,"3882":69,"3885":103,"3886":14,"3887":3,"3888":140,"3889":3,"3890":4,"3891":7,"3892":44,"3893":0,"3895":3,"3896":17,"3898":17,"3900":6,"3902":15,"3903":41,"3904":54,"3909":355,"3910":1519,"3911":184,"3912":993,"3913":176,"3915":612,"3916":33,"3918":236,"3919":192,"3920":49,"3921":6,"3922":428,"3923":19,"3925":238,"3926":159,"3927":68,"3928":9,"3929":37,"3930":850,"3931":1170,"3933":34,"3934":913,"3936":553,"3937":62,"3938":132,"3939":696,"3940":188,"3941":652,"3942":121,"3943":51,"3944":9,"3945":51,"3946":18,"3950":283,"3951":50,"3953":394,"3954":10,"3956":142,"3957":25,"3958":16,"3959":30,"3960":82,"3962":38,"3964":15,"3965":3,"3966":40,"3967":10,"3971":185,"3975":1451,"3976":1856,"3977":9921,"3978":5067,"3979":19,"3980":221,"3981":372,"3984":440,"3987":88,"3988":54,"3990":6,"3991":21,"3992":67,"3995":489,"3996":310}

const POSTCODE_AREA_KM2: Record<string, number> = {"3000": 2.48, "3002": 1.86, "3003": 6.58, "3004": 4.04, "3006": 1.85, "3008": 3.15, "3011": 5.97, "3012": 15.26, "3013": 5.66, "3015": 8.81, "3016": 7.37, "3018": 17.68, "3019": 4.32, "3020": 25.11, "3021": 19.5, "3022": 2.13, "3023": 39.52, "3024": 143.88, "3025": 14.04, "3026": 28.02, "3027": 3.83, "3028": 15.92, "3029": 117.8, "3030": 240.14, "3031": 5.02, "3032": 9.75, "3033": 9.07, "3034": 5.41, "3036": 18.15, "3037": 22.55, "3038": 13.35, "3039": 4.36, "3040": 8.74, "3041": 8.23, "3042": 8.89, "3043": 12.4, "3044": 8.02, "3045": 27.04, "3046": 14.3, "3047": 11.49, "3048": 7.76, "3049": 10.07, "3051": 2.35, "3052": 4.06, "3053": 1.75, "3054": 2.3, "3055": 3.23, "3056": 4.98, "3057": 2.26, "3058": 11.7, "3059": 30.56, "3060": 5.23, "3061": 12.25, "3062": 5.41, "3063": 45.04, "3064": 132.22, "3065": 1.42, "3066": 1.33, "3067": 1.83, "3068": 4.05, "3070": 6.01, "3071": 5.13, "3072": 11.41, "3073": 19.03, "3074": 14.74, "3075": 7.72, "3076": 35.27, "3078": 6.36, "3079": 7.59, "3081": 6.23, "3082": 13.07, "3083": 18.51, "3084": 13.11, "3085": 7.5, "3087": 3.75, "3088": 13.23, "3089": 17.84, "3090": 10.98, "3091": 15.35, "3093": 6.82, "3094": 3.83, "3095": 30.21, "3096": 8.99, "3097": 39.78, "3099": 100.0, "3101": 10.48, "3102": 4.06, "3103": 5.27, "3104": 9.09, "3105": 6.51, "3106": 16.12, "3107": 5.92, "3108": 8.8, "3109": 11.11, "3111": 11.69, "3113": 26.11, "3114": 9.48, "3115": 23.22, "3116": 22.2, "3121": 6.21, "3122": 5.88, "3123": 3.48, "3124": 7.59, "3125": 6.08, "3126": 3.13, "3127": 6.13, "3128": 7.01, "3129": 6.13, "3130": 12.2, "3131": 9.15, "3132": 6.63, "3133": 10.79, "3134": 22.88, "3135": 9.18, "3136": 23.01, "3137": 12.68, "3138": 12.5, "3139": 238.19, "3140": 29.17, "3141": 3.55, "3142": 4.27, "3143": 2.16, "3144": 3.42, "3145": 8.98, "3146": 8.24, "3147": 5.46, "3148": 3.0, "3149": 15.18, "3150": 27.28, "3151": 4.26, "3152": 22.26, "3153": 14.48, "3154": 6.37, "3155": 11.34, "3156": 53.51, "3158": 6.22, "3159": 14.03, "3160": 20.95, "3161": 4.2, "3162": 4.74, "3163": 7.21, "3165": 9.01, "3166": 8.47, "3167": 6.65, "3168": 9.41, "3169": 11.45, "3170": 10.72, "3171": 11.09, "3172": 12.75, "3173": 21.71, "3174": 12.3, "3175": 73.83, "3177": 5.19, "3178": 21.77, "3179": 8.69, "3180": 5.67, "3181": 2.91, "3182": 3.71, "3183": 3.03, "3184": 2.6, "3185": 3.15, "3186": 8.37, "3187": 5.62, "3188": 5.75, "3189": 4.58, "3190": 3.66, "3191": 3.71, "3192": 10.59, "3193": 8.33, "3194": 7.53, "3195": 24.48, "3196": 10.68, "3197": 5.82, "3198": 12.4, "3199": 34.34, "3200": 5.12, "3201": 20.31, "3202": 7.12, "3204": 8.36, "3205": 2.19, "3206": 3.69, "3207": 9.67, "3211": 181.2, "3212": 189.57, "3213": 250.77, "3214": 27.22, "3215": 17.08, "3216": 49.71, "3217": 134.84, "3218": 90.89, "3219": 15.79, "3220": 11.54, "3221": 111.23, "3222": 145.12, "3223": 71.86, "3224": 62.52, "3225": 31.72, "3226": 18.51, "3227": 74.27, "3228": 102.75, "3230": 96.76, "3231": 58.67, "3232": 102.65, "3233": 186.98, "3234": 150.57, "3235": 190.38, "3236": 47.69, "3237": 378.14, "3238": 234.61, "3239": 383.68, "3240": 218.09, "3241": 620.13, "3242": 132.35, "3243": 257.63, "3249": 1244.18, "3250": 82.98, "3251": 292.1, "3254": 17.64, "3260": 1107.73, "3264": 119.38, "3265": 895.86, "3266": 568.11, "3267": 93.5, "3268": 585.15, "3269": 201.14, "3270": 40.13, "3271": 436.65, "3272": 673.72, "3273": 223.54, "3274": 276.61, "3275": 16.13, "3276": 334.94, "3277": 211.92, "3278": 61.08, "3279": 125.98, "3280": 77.51, "3281": 160.21, "3282": 62.71, "3283": 382.98, "3284": 221.48, "3285": 411.2, "3286": 389.2, "3287": 330.53, "3289": 567.18, "3292": 225.21, "3293": 482.5, "3294": 931.45, "3300": 322.63, "3301": 979.3, "3302": 424.72, "3303": 483.44, "3304": 1981.4, "3305": 801.81, "3309": 113.67, "3310": 123.2, "3311": 371.1, "3312": 2976.58, "3314": 1399.14, "3315": 1324.82, "3317": 383.59, "3318": 1302.06, "3319": 578.94, "3321": 327.72, "3322": 114.68, "3323": 226.0, "3324": 390.4, "3325": 494.54, "3328": 60.76, "3329": 296.22, "3330": 186.74, "3331": 264.06, "3332": 88.32, "3333": 241.75, "3334": 257.58, "3335": 55.09, "3336": 38.18, "3337": 154.91, "3338": 113.06, "3340": 600.32, "3341": 156.43, "3342": 446.81, "3345": 46.11, "3350": 86.73, "3351": 1517.86, "3352": 1919.93, "3355": 30.36, "3356": 13.84, "3357": 25.44, "3358": 4.92, "3360": 287.31, "3361": 463.53, "3363": 161.8, "3364": 584.97, "3370": 272.53, "3371": 311.63, "3373": 888.4, "3374": 154.92, "3375": 367.28, "3377": 1324.64, "3378": 308.34, "3379": 1386.94, "3380": 93.14, "3381": 783.81, "3384": 625.39, "3385": 836.43, "3387": 882.93, "3388": 494.64, "3390": 440.04, "3391": 343.87, "3392": 609.76, "3393": 1395.05, "3395": 833.65, "3396": 914.87, "3400": 23.83, "3401": 4611.45, "3407": 581.29, "3409": 1588.78, "3412": 323.25, "3413": 977.4, "3414": 693.96, "3415": 47.47, "3418": 2954.29, "3419": 1027.27, "3420": 1674.2, "3423": 716.22, "3424": 1363.52, "3427": 67.75, "3428": 33.68, "3429": 173.63, "3430": 86.88, "3431": 72.59, "3432": 27.65, "3433": 25.75, "3434": 167.11, "3435": 263.35, "3437": 184.83, "3438": 26.22, "3440": 38.97, "3441": 34.02, "3442": 275.74, "3444": 935.74, "3446": 88.2, "3447": 47.96, "3448": 220.36, "3450": 22.88, "3451": 311.84, "3453": 171.7, "3458": 351.95, "3460": 45.05, "3461": 551.85, "3462": 139.62, "3463": 530.65, "3464": 116.27, "3465": 880.52, "3467": 102.81, "3468": 222.45, "3469": 228.74, "3472": 461.45, "3475": 508.92, "3477": 2037.78, "3478": 488.86, "3480": 1438.57, "3482": 517.72, "3483": 1177.48, "3485": 627.44, "3487": 317.6, "3488": 307.59, "3489": 453.17, "3490": 15437.95, "3491": 1143.69, "3494": 930.72, "3496": 3380.78, "3498": 64.52, "3500": 78.04, "3501": 1022.88, "3505": 537.61, "3506": 433.41, "3507": 462.73, "3509": 619.98, "3512": 1290.43, "3515": 226.46, "3516": 340.64, "3517": 999.13, "3518": 1130.45, "3520": 100.05, "3521": 115.81, "3522": 193.62, "3523": 680.53, "3525": 1065.83, "3527": 1187.31, "3529": 291.69, "3530": 485.38, "3531": 331.77, "3533": 1361.4, "3537": 781.55, "3540": 521.5, "3542": 394.01, "3544": 1004.34, "3546": 1235.97, "3549": 980.37, "3550": 52.73, "3551": 1767.49, "3555": 40.91, "3556": 253.37, "3557": 268.64, "3558": 345.84, "3559": 567.15, "3561": 645.19, "3562": 141.04, "3563": 119.7, "3564": 640.57, "3565": 57.39, "3566": 131.53, "3567": 159.52, "3568": 514.44, "3570": 570.28, "3571": 348.62, "3572": 274.07, "3573": 630.23, "3575": 782.52, "3576": 146.09, "3579": 1943.56, "3580": 59.08, "3581": 144.6, "3583": 28.76, "3584": 100.79, "3585": 1073.56, "3586": 210.93, "3588": 32.85, "3589": 30.19, "3590": 32.63, "3591": 18.91, "3594": 29.03, "3595": 36.58, "3596": 141.15, "3597": 1149.01, "3599": 163.98, "3607": 80.68, "3608": 532.87, "3610": 264.41, "3612": 469.47, "3614": 84.81, "3616": 280.65, "3617": 33.34, "3618": 55.84, "3620": 360.15, "3621": 186.79, "3622": 163.45, "3623": 130.43, "3624": 84.09, "3629": 306.93, "3630": 141.93, "3631": 642.07, "3633": 54.13, "3634": 309.08, "3635": 181.44, "3636": 393.68, "3637": 231.22, "3638": 445.64, "3639": 500.37, "3640": 163.88, "3641": 252.74, "3644": 474.92, "3646": 340.98, "3647": 16.5, "3649": 162.09, "3658": 565.57, "3659": 177.94, "3660": 629.29, "3662": 412.66, "3663": 68.69, "3664": 228.94, "3665": 185.24, "3666": 1367.63, "3669": 835.62, "3670": 253.17, "3672": 315.3, "3673": 897.19, "3675": 478.21, "3677": 48.8, "3678": 2455.19, "3682": 340.66, "3683": 267.41, "3685": 351.33, "3687": 36.56, "3688": 191.81, "3690": 81.56, "3691": 1836.02, "3695": 181.88, "3697": 140.62, "3698": 48.83, "3699": 502.97, "3700": 279.74, "3701": 3023.12, "3704": 168.36, "3705": 238.42, "3707": 2318.08, "3708": 75.44, "3709": 542.55, "3711": 61.37, "3712": 328.13, "3713": 675.93, "3714": 618.0, "3715": 235.27, "3717": 1053.32, "3718": 88.37, "3719": 236.46, "3720": 192.63, "3722": 404.04, "3723": 3119.72, "3725": 309.47, "3726": 245.46, "3727": 246.65, "3728": 376.27, "3730": 485.67, "3732": 254.31, "3733": 57.67, "3735": 208.16, "3737": 1740.74, "3738": 27.75, "3739": 53.47, "3740": 679.68, "3741": 752.34, "3744": 43.99, "3746": 56.32, "3747": 423.81, "3749": 186.76, "3750": 53.89, "3751": 27.24, "3752": 21.45, "3753": 111.72, "3754": 56.06, "3755": 28.39, "3756": 200.88, "3757": 285.5, "3758": 44.71, "3759": 21.09, "3760": 14.75, "3761": 39.79, "3762": 40.59, "3763": 115.14, "3764": 439.09, "3765": 11.03, "3766": 8.47, "3767": 7.94, "3770": 135.01, "3775": 173.76, "3777": 373.38, "3778": 220.43, "3779": 580.42, "3781": 42.37, "3782": 88.7, "3783": 202.34, "3785": 5.51, "3786": 4.51, "3787": 3.42, "3788": 17.75, "3789": 6.66, "3791": 12.05, "3792": 3.98, "3793": 19.88, "3795": 30.17, "3796": 16.99, "3797": 142.62, "3799": 706.22, "3802": 15.13, "3803": 8.41, "3804": 31.65, "3805": 27.58, "3806": 45.77, "3807": 14.7, "3808": 35.28, "3809": 48.06, "3810": 142.72, "3812": 97.38, "3813": 69.69, "3814": 77.73, "3815": 103.92, "3816": 151.42, "3818": 279.63, "3820": 74.29, "3821": 298.53, "3822": 62.76, "3823": 122.46, "3824": 213.49, "3825": 1871.94, "3831": 176.2, "3832": 52.41, "3833": 931.56, "3835": 65.7, "3840": 341.19, "3842": 21.45, "3844": 577.04, "3847": 485.76, "3850": 48.61, "3851": 1883.44, "3852": 8.65, "3854": 172.36, "3856": 148.76, "3857": 67.57, "3858": 2574.77, "3859": 193.18, "3860": 1396.84, "3862": 3055.35, "3864": 187.18, "3865": 12.91, "3869": 97.23, "3870": 273.53, "3871": 291.25, "3873": 92.76, "3874": 269.26, "3875": 2405.05, "3878": 18.08, "3880": 167.7, "3882": 68.26, "3885": 3509.4, "3886": 55.28, "3887": 318.83, "3888": 3372.97, "3889": 1714.11, "3890": 1717.2, "3891": 1330.87, "3892": 243.84, "3893": 528.09, "3895": 286.76, "3896": 1097.71, "3898": 1392.35, "3900": 1211.47, "3902": 26.49, "3903": 41.63, "3904": 27.61, "3909": 327.21, "3910": 28.84, "3911": 18.69, "3912": 72.33, "3913": 23.62, "3915": 64.83, "3916": 35.18, "3918": 17.22, "3919": 6.56, "3920": 15.4, "3921": 170.23, "3922": 67.95, "3923": 17.43, "3925": 30.78, "3926": 54.12, "3927": 14.91, "3928": 28.74, "3929": 55.13, "3930": 23.21, "3931": 21.09, "3933": 42.88, "3934": 30.21, "3936": 45.06, "3937": 38.69, "3938": 4.29, "3939": 98.51, "3940": 4.64, "3941": 24.39, "3942": 6.29, "3943": 7.01, "3944": 11.33, "3945": 153.62, "3946": 46.16, "3950": 120.98, "3951": 167.1, "3953": 504.83, "3954": 36.81, "3956": 498.46, "3957": 65.31, "3958": 108.98, "3959": 211.62, "3960": 831.52, "3962": 150.24, "3964": 2.89, "3965": 8.87, "3966": 124.13, "3967": 87.96, "3971": 835.93, "3975": 13.38, "3976": 13.34, "3977": 142.18, "3978": 96.51, "3979": 69.86, "3980": 37.03, "3981": 203.78, "3984": 235.05, "3987": 79.55, "3988": 126.68, "3990": 25.77, "3991": 49.19, "3992": 99.05, "3995": 198.9, "3996": 151.81};

// Catchment radius is now computed dynamically per postcode in lookupKids0to4


// ── Geocode address ────────────────────────────────────────────────────────────
async function geocodeWithGoogle(address: string): Promise<{ lat: number; lng: number } | null> {
  if (!GOOGLE_API_KEY) return null
  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address + ', Australia')}&key=${GOOGLE_API_KEY}`
    const res  = await fetch(url)
    const data = await res.json()
    if (data.status === 'OK' && data.results?.[0]) {
      const loc = data.results[0].geometry.location
      return { lat: loc.lat, lng: loc.lng }
    }
    console.warn('map-data google geocode non-OK:', { status: data.status, error_message: data.error_message })
  } catch (err) {
    console.warn('map-data google geocode error:', String(err))
  }
  return null
}

// Fallback geocoder (OpenStreetMap Nominatim, no key). Low volume only.
const NOMINATIM_HEADERS = { 'User-Agent': 'Acquira/1.0 (acquira-app.vercel.app)', 'Accept-Language': 'en-AU' }

async function geocodeWithNominatim(address: string): Promise<{ lat: number; lng: number; postcode?: string } | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&addressdetails=1&countrycodes=au&q=${encodeURIComponent(address)}`
    const res = await fetch(url, { headers: NOMINATIM_HEADERS })
    if (!res.ok) {
      console.warn('map-data nominatim non-OK:', res.status)
      return null
    }
    const data = await res.json() as Array<{ lat: string; lon: string; address?: { postcode?: string } }>
    if (data?.[0]) {
      const lat = Number(data[0].lat), lng = Number(data[0].lon)
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        return { lat, lng, postcode: normalisePostcode(data[0].address?.postcode) ?? undefined }
      }
    }
  } catch (err) {
    console.warn('map-data nominatim error:', String(err))
  }
  return null
}

async function geocodeAddress(address: string): Promise<{ lat: number; lng: number; postcode?: string } | null> {
  return (await geocodeWithGoogle(address)) ?? (await geocodeWithNominatim(address))
}

// ── Postcode resolution ────────────────────────────────────────────────────────
// The kids 0–4 estimate is keyed on postcode, so the postcode must be resolved
// from evidence. Order: caller-supplied → typed in the address → forward
// geocoder → Google reverse → Nominatim reverse. Never default to a number.
function normalisePostcode(raw: unknown): string | null {
  const m = String(raw ?? '').match(/\b(\d{4})\b/)
  return m ? m[1] : null
}

// Postcode typed at the end of the address ("..., Brighton VIC 3186").
// Anchored to the end so a 4-digit street number is never mistaken for one.
function postcodeFromText(text: string): string | null {
  const m = String(text ?? '').trim().match(/(?:^|[\s,])(\d{4})\s*(?:,?\s*australia)?\.?$/i)
  return m ? m[1] : null
}

async function reverseGeocodeGoogle(lat: number, lng: number): Promise<string | null> {
  if (!GOOGLE_API_KEY) return null
  try {
    const res  = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${GOOGLE_API_KEY}`)
    const data = await res.json()
    if (data.status !== 'OK') {
      console.warn('map-data google reverse geocode non-OK:', { status: data.status })
      return null
    }
    for (const result of data.results ?? []) {
      for (const comp of result.address_components ?? []) {
        if (comp.types?.includes('postal_code')) return normalisePostcode(comp.long_name)
      }
    }
  } catch (err) {
    console.warn('map-data google reverse geocode error:', String(err))
  }
  return null
}

async function reverseGeocodeNominatim(lat: number, lng: number): Promise<string | null> {
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=18&addressdetails=1&lat=${lat}&lon=${lng}`, { headers: NOMINATIM_HEADERS })
    if (!res.ok) {
      console.warn('map-data nominatim reverse non-OK:', res.status)
      return null
    }
    const data = await res.json() as { address?: { postcode?: string } }
    return normalisePostcode(data?.address?.postcode)
  } catch (err) {
    console.warn('map-data nominatim reverse error:', String(err))
  }
  return null
}

// ── Supply analysis ────────────────────────────────────────────────────────────
function analyseSupply(competitors: NearbyCentreRow[], targetPlaces: number) {
  const totalPlaces    = competitors.reduce((sum, c) => sum + (c.licensed_places || 0), 0) + targetPlaces
  const exceeding      = competitors.filter(c => c.nqs_rating === 'Exceeding NQS').length
  const workingTowards = competitors.filter(c => c.nqs_rating === 'Working Towards NQS').length
  return { totalPlaces, exceeding, workingTowards }
}

// ── Demand zone classification ─────────────────────────────────────────────────
// Thresholds calibrated against real ACECQA data + ABS population:
//
// Methodology: kids (0-4, ABS 2021 + growth + catchment area scaling)
//              divided by licensed places (ACECQA, within dynamic radius)
//
// Calibration reference (ABS Preschool Education 2024 + ACECQA occupancy data):
//   - National LDC occupancy: ~79% (ACECQA operational data)
//   - At equilibrium (healthy market), operators run 75-85% occupancy
//   - Brighton 3186 (mature, well-supplied): 945 kids / 737 places = 1.28 k/p → Balanced ✓
//   - Growth corridors (Tarneit, Kalkallo): 10-20+ k/p → Undersupplied ✓
//
// Thresholds (evidence-based, calibrated to real VIC markets):
//   > 2.0  → Undersupplied  (demand outstrips supply; waitlists, pricing power)
//   1.0–2.0 → Balanced      (competitive market; operators targeting 75-85% occupancy)
//   < 1.0  → Oversupplied   (more places than catchment demand can support)
//
// Source: ABS Preschool Education Australia 2024; ACECQA NQF Snapshot data;
//         Productivity Commission Report on Government Services 2024.
function demandZone(kidsPerPlace: number): 'undersupplied' | 'balanced' | 'oversupplied' {
  if (kidsPerPlace >= 2.0) return 'undersupplied'
  if (kidsPerPlace >= 1.0) return 'balanced'
  return 'oversupplied'
}

// ── ABS demand lookup ──────────────────────────────────────────────────────────
// Primary: exact postcode match
// Fallback 1: adjacent postcode average (±1, ±2) for postcodes missing from ABS
// Fallback 2: VIC metro/regional estimate based on postcode range
interface DemandLookup {
  kids: number | null
  source: string
  radiusKm: number
  detail: {
    abs2021Raw: number
    growthFactor: number
    growthPct: number
    postcodeAreaKm2: number
    catchmentAreaKm2: number
    areaRatioPct: number
    yearEstimate: number
    radiusKm: number
    radiusLabel: string
  } | null
}

function lookupKids0to4(postcode: string): DemandLookup {
  const YEAR_ESTIMATE = new Date().getFullYear()

  function growthFactor(p: number): number {
    if (p >= 3500) return 1.18
    if (p >= 3300) return 1.10
    if (p >= 3208) return 1.06
    return 1.04
  }

  // ── Multi-postcode greedy catchment fill ────────────────────────────────────
  // Bug fix: the old algorithm capped at ratio=1.0, counting only the origin
  // postcode even when the catchment circle spans 3–5 postcodes (common in
  // dense inner suburbs where postcodes are 2–7 km² but the 2km circle is 12.6 km²).
  // Fix: fill the catchment area greedily from neighbouring postcodes ±12,
  // proportional to each postcode's area contribution.
  function fillCatchment(originPostcode: string, gf: number): {
    kids: number; radiusKm: number; catchmentAreaKm2: number
    postcodesSampled: number; coveragePct: number; primaryPostcodeRaw: number
  } {
    const op = parseInt(originPostcode)
    const originArea = POSTCODE_AREA_KM2[originPostcode]
    const radiusKm = getRadiusKm(originArea)
    const catchmentArea = Math.PI * radiusKm * radiusKm

    let remaining = catchmentArea
    let totalKids = 0
    let postcodesSampled = 0
    let primaryRaw = 0

    // Centre-outward: 0, ±1, ±2 … ±12
    const offsets = [0,-1,1,-2,2,-3,3,-4,4,-5,5,-6,6,-7,7,-8,8,-9,9,-10,10,-11,11,-12,12]
    for (const offset of offsets) {
      if (remaining <= 0.01) break
      const pc   = String(op + offset)
      const area = POSTCODE_AREA_KM2[pc]
      const kids = ABS_KIDS_0_4[pc]
      if (!area || area <= 0 || kids === undefined || kids <= 0) continue
      // Skip large postcodes (>80 km²) beyond origin — geographically unlikely to be adjacent in metro
      if (area > 80 && offset !== 0) continue
      const used = Math.min(area, remaining)
      totalKids += kids * gf * (used / area)
      if (offset === 0) primaryRaw = kids
      remaining -= used
      postcodesSampled++
    }

    return {
      kids:               Math.round(totalKids),
      radiusKm,
      catchmentAreaKm2:   parseFloat(catchmentArea.toFixed(1)),
      postcodesSampled,
      coveragePct:        Math.round((1 - Math.max(remaining, 0) / catchmentArea) * 100),
      primaryPostcodeRaw: primaryRaw,
    }
  }

  const p  = parseInt(postcode)
  const gf = isNaN(p) ? 1.04 : growthFactor(p)

  // Check if we have data for this postcode or any immediate neighbour
  const hasData = ABS_KIDS_0_4[postcode] !== undefined ||
    [-2,-1,1,2].some(o => ABS_KIDS_0_4[String(p + o)] !== undefined)

  if (!isNaN(p) && hasData) {
    const { kids, radiusKm, catchmentAreaKm2, postcodesSampled, coveragePct, primaryPostcodeRaw } =
      fillCatchment(postcode, gf)
    return {
      kids,
      source: `ABS 2021 Census (${radiusKm}km catchment, ${postcodesSampled} postcode${postcodesSampled !== 1 ? 's' : ''})`,
      radiusKm,
      detail: {
        abs2021Raw:       primaryPostcodeRaw,
        growthFactor:     gf,
        growthPct:        Math.round((gf - 1) * 100),
        postcodeAreaKm2:  POSTCODE_AREA_KM2[postcode] || 0,
        catchmentAreaKm2,
        areaRatioPct:     coveragePct,   // now = % of catchment area covered by data
        yearEstimate:     YEAR_ESTIMATE,
        radiusKm,
        radiusLabel:      getRadiusLabel(radiusKm),
      },
    }
  }

  // Fallback regional estimates (no postcode data)
  if (!isNaN(p)) {
    if (p >= 3500) return { kids: Math.round(950  * 1.18), source: 'ABS estimate (outer growth corridor)', radiusKm: 5, detail: null }
    if (p >= 3300) return { kids: Math.round(800  * 1.10), source: 'ABS estimate (middle suburban VIC)',   radiusKm: 3, detail: null }
    if (p >= 3208) return { kids: Math.round(700  * 1.06), source: 'ABS estimate (suburban VIC)',          radiusKm: 3, detail: null }
    if (p >= 3000) return { kids: Math.round(1100 * 1.04), source: 'ABS estimate (inner metro VIC)',       radiusKm: 2, detail: null }
    if (p >= 8000) return { kids: 400,                     source: 'ABS estimate (VIC PO Box)',            radiusKm: 3, detail: null }
  }

  // No fabricated default: outside VIC coverage or unresolved postcode → no estimate.
  return { kids: null, source: 'No ABS 0–4 data for this postcode (VIC coverage only)', radiusKm: 3, detail: null }
}

export async function POST(req: NextRequest) {
  try {
    const { address, suburb, state, postcode, licensed_places, lat_override, lng_override } = await req.json()

    if (!address && lat_override === undefined) {
      return NextResponse.json({ error: 'Address or coordinates required' }, { status: 400 })
    }

    // ── 1. Geocode (skip if lat/lng passed directly from interactive map drag) ──
    let coords: { lat: number; lng: number; postcode?: string } | null = null
    const tail = [suburb, state, postcode].filter(Boolean).join(' ')
    const addrLower = String(address ?? '').toLowerCase()
    const alreadyHasLocality = (postcode && addrLower.includes(String(postcode).toLowerCase()))
      || (suburb && addrLower.includes(String(suburb).toLowerCase()))
    const fullAddress = tail && !alreadyHasLocality ? `${address}, ${tail}` : String(address ?? '')

    if (lat_override !== undefined && lng_override !== undefined) {
      coords = { lat: lat_override, lng: lng_override }
    } else {
      coords = await geocodeAddress(fullAddress)
    }

    if (!coords) {
      console.warn('map-data geocode failed:', { address: fullAddress })
      return NextResponse.json({ error: 'Could not geocode address', code: 'geocode_failed' }, { status: 400 })
    }
    if (!Number.isFinite(coords.lat) || !Number.isFinite(coords.lng)) {
      console.warn('map-data invalid coordinates:', { coords, address: fullAddress })
      return NextResponse.json({ error: 'Invalid coordinates returned for address', code: 'invalid_coordinates' }, { status: 400 })
    }

    // ── 1b. Resolve postcode (drives both supply radius and demand catchment) ──
    // Resolve postcode from evidence (see resolution order above lookupKids0to4).
    let resolvedPostcode = normalisePostcode(postcode)
      ?? postcodeFromText(String(address ?? ''))
      ?? coords.postcode
      ?? null
    if (!resolvedPostcode) resolvedPostcode = await reverseGeocodeGoogle(coords.lat, coords.lng)
    if (!resolvedPostcode) resolvedPostcode = await reverseGeocodeNominatim(coords.lat, coords.lng)

    if (!resolvedPostcode) {
      console.warn('map-data postcode unresolved:', { address: fullAddress, coords })
      return NextResponse.json({ error: 'Could not determine the postcode for this location. Add the postcode to the address or use the postcode tab.', code: 'postcode_unresolved' }, { status: 422 })
    }

    // ── 2. Determine dynamic radius from postcode area ────────────────────────
    const postcodeAreaForRadius = POSTCODE_AREA_KM2[resolvedPostcode]
    const dynamicRadiusKm = getRadiusKm(postcodeAreaForRadius)
    const dynamicRadiusM  = dynamicRadiusKm * 1000

    // ── 3. Query nearby centres ────────────────────────────────────────────────
    const { data: competitors, error } = await supabase.rpc('get_nearby_centres', {
      target_lat: coords.lat,
      target_lng: coords.lng,
      radius_m:   dynamicRadiusM,
    })

    if (error) {
      console.error('Supabase error:', error)
      return NextResponse.json({ error: 'DB query failed' }, { status: 500 })
    }

    // Site-mode inclusion rule:
    // - Report pages pass the subject centre's licensed_places, so exclude the likely
    //   target from the competitor list and add known subject places back via analyseSupply().
    // - Public try-map searches pass licensed_places = 0, so keep all ACECQA centres
    //   returned in the radius. This makes "Licensed places / catchment total" include
    //   the searched centre when the searched address is itself an operating centre.
    const shouldExcludeTarget = (licensed_places || 0) > 0

    const filtered = ((competitors ?? []) as NearbyCentreRow[]).filter(c => {
      if (!shouldExcludeTarget) return true

      return !c.service_name?.toLowerCase().includes(
        address.toLowerCase().split(' ')[0] || '__'
      )
    })

    // ── 4. Supply analysis ─────────────────────────────────────────────────────
    const supply = analyseSupply(filtered, licensed_places || 0)

    // ── 5. ABS demand lookup ───────────────────────────────────────────────────
    const { kids: estimatedKids0to4, source: demandSource, detail: demandDetail, radiusKm: finalRadiusKm } = lookupKids0to4(resolvedPostcode)
    if (estimatedKids0to4 === null) {
      return NextResponse.json({ error: `No ABS 0–4 population data for postcode ${resolvedPostcode}. The supply map currently covers Victoria only.`, code: 'no_demand_data', postcode: resolvedPostcode }, { status: 422 })
    }
    // Use demand lookup's radius (based on resolved postcode) if available, else dynamic from input postcode
    const catchmentRadiusKm = finalRadiusKm ?? dynamicRadiusKm

    const kidsPerPlace = supply.totalPlaces > 0
      ? parseFloat((estimatedKids0to4 / supply.totalPlaces).toFixed(2))
      : 0

    const zone = demandZone(kidsPerPlace)

    // ── 5. Return ──────────────────────────────────────────────────────────────
    return NextResponse.json({
      target: {
        lat:             coords.lat,
        lng:             coords.lng,
        address:         fullAddress,
        licensed_places: licensed_places || 0,
      },
      competitors: filtered.map(c => ({
        id:              c.service_id,
        name:            c.service_name,
        suburb:          c.suburb,
        nqs_rating:      c.nqs_rating,
        licensed_places: c.licensed_places,
        distance_m:      Math.round(c.distance_m ?? 0),
        lat:             c.lat,
        lng:             c.lng,
      })),
      demand: {
        estimated_kids_0to4:   estimatedKids0to4,
        total_licensed_places: supply.totalPlaces,
        kids_per_place:        kidsPerPlace,
        zone,
        resolved_postcode:     resolvedPostcode,
        data_source:           demandSource,
        census_year:           2021,
        demand_detail:         demandDetail,
      },
      stats: {
        total_competitors:    filtered.length,
        exceeding_nqs:        supply.exceeding,
        working_towards_nqs:  supply.workingTowards,
        radius_m:             catchmentRadiusKm * 1000,
        radius_km:            catchmentRadiusKm,
        radius_label:         getRadiusLabel(catchmentRadiusKm),
      }
    })

  } catch (err) {
    console.error('map-data error:', err)
    return NextResponse.json({ error: 'Internal error' }, { status: 500 })
  }
}
